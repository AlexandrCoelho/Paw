const mongoose = require('mongoose');
const socketModule = require('../config/socket');
const Order = require('../models/OrderModel');
const Product = require('../models/ProductModel');
const Supermarket = require('../models/SupermarketModel');
const User = require('../models/UserModel');
const Coupon = require('../models/CupomModel');
const Counter = require('../models/CounterModel');
const StockReservation = require('../models/StockReservationModel');
const bcrypt = require('bcrypt');
const config = require('../config/config');
const emailService = require('./emailService');

const orderService = {};
const VALOR_PATAMAR_FIDELIDADE = 100;
const VALOR_CUPAO_FIDELIDADE = 5;
const MESES_VALIDADE_CUPAO_CANCELAMENTO = 12;
const MINUTOS_RESERVA_STOCK = 5;
const MENSAGEM_CUPAO_DEVOLUCAO = 'Pedimos desculpa mas nao conseguimos dar continuidade à sua encomenda, enviamos um cupão como forma de devolução!';

/**
 * Repõe o stock dos produtos de uma encomenda cancelada.
 * Centraliza a lógica usada por orderService e supermarketService.
 */
orderService.reporStock = async function (produtos) {
    for (const item of produtos) {
        await Product.findByIdAndUpdate(item.produtoId, { $inc: { stockDisponivel: item.quantidade } });
    }
};

orderService.criarReservaStock = async function (clienteId, dadosReserva) {
    const { supermercadoId, produtos } = dadosReserva;
    if (!clienteId || !supermercadoId || !produtos || produtos.length === 0) {
        throw new Error('Dados de reserva inválidos.');
    }

    await orderService.libertarReservasExpiradas({ clienteId });
    await cancelarReservasAtivasCliente(clienteId, supermercadoId);

    const supermercado = await Supermarket.findOne({ _id: supermercadoId, estadoAprovacao: 'Aprovado' });
    if (!supermercado) throw new Error('Supermercado não encontrado ou não aprovado.');

    const produtoIds = produtos.map(p => p.produtoId);
    const produtosDB = await Product.find({ _id: { $in: produtoIds }, supermercadoId, ativo: true });
    if (produtosDB.length !== produtoIds.length) throw new Error('Um ou mais produtos não estão disponíveis nesta loja.');

    const session = await mongoose.startSession();
    session.startTransaction();
    try {
        for (const item of produtos) {
            const produto = produtosDB.find(p => p._id.toString() === item.produtoId);
            if (!produto || item.quantidade < 1) {
                throw new Error('Quantidade inválida na reserva.');
            }

            const res = await Product.findOneAndUpdate(
                { _id: item.produtoId, stockDisponivel: { $gte: item.quantidade } },
                { $inc: { stockDisponivel: -item.quantidade } },
                { session, new: true }
            );

            if (!res) {
                throw new Error(`Stock insuficiente para "${produto.nome}". Disponível: ${produto.stockDisponivel}.`);
            }
        }

        const expiraEm = new Date(Date.now() + MINUTOS_RESERVA_STOCK * 60 * 1000);
        const [reserva] = await StockReservation.create([{
            clienteId,
            supermercadoId,
            produtos: produtos.map(p => ({ produtoId: p.produtoId, quantidade: p.quantidade })),
            expiraEm
        }], { session });

        await session.commitTransaction();
        return reserva;
    } catch (err) {
        await session.abortTransaction();
        throw err;
    } finally {
        session.endSession();
    }
};

orderService.cancelarReservaStock = async function (clienteId, reservaId) {
    const reserva = await StockReservation.findOne({ _id: reservaId, clienteId, estado: 'ativa' });
    if (!reserva) return null;

    await libertarReserva(reserva, 'cancelada');
    return reserva;
};

orderService.libertarReservasExpiradas = async function (filtro = {}) {
    const query = {
        estado: 'ativa',
        expiraEm: { $lte: new Date() }
    };
    if (filtro.clienteId) query.clienteId = filtro.clienteId;

    const reservas = await StockReservation.find(query);
    for (const reserva of reservas) {
        await libertarReserva(reserva, 'expirada');
    }
    return reservas.length;
};

/**
 * Função auxiliar para gerir o utilizador em vendas de balcão (POS).
 */
async function obterOuCriarConsumidorFinal(snapshot) {
    const emailFinal = snapshot?.email || 'consumidor.final@paw.com';
    const nifFinal = snapshot?.nif || undefined;

    let query = { email: emailFinal };
    if (nifFinal) {
        query = { $or: [{ email: emailFinal }, { nif: nifFinal }] };
    }

    let cliente = await User.findOne(query);

    if (!cliente) {
        const passwordTemp = config.DEFAULT_ADMIN_PASSWORD || 'ChangeMe123!';
        const hash = await bcrypt.hash(passwordTemp, config.SALT_ROUNDS || 10);

        cliente = await User.create({
            nome: snapshot?.nome || 'Consumidor Final',
            email: emailFinal,
            password: hash,
            telefone: snapshot?.telefone || '900000000',
            nif: nifFinal,
            morada: snapshot?.morada || 'Venda Local em Loja',
            role: 'clientes'
        });
    }
    return cliente._id;
}

/**
 * Gera um número de fatura sequencial e atómico.
 */
async function gerarNumeroFatura(supermercadoId) {
    const anoAtual = new Date().getFullYear();
    const counterId = `fatura_${supermercadoId}_${anoAtual}`;

    const counter = await Counter.findOneAndUpdate(
        { _id: counterId },
        { $inc: { seq: 1 } },
        { upsert: true, new: true }
    );

    const sequencial = counter.seq.toString().padStart(4, '0');
    return `FT ${anoAtual}/${sequencial}`;
}

function deveConfirmarSemStripe(encomenda) {
    return encomenda.origem === 'caixa' || !['cartao', 'multibanco'].includes(encomenda.metodoPagamento);
}

function gerarCodigoLevantamento() {
    return Math.floor(100000 + Math.random() * 900000).toString();
}

function enviarEmailCodigoLevantamento(encomenda, supermercado) {
    if (!encomenda.codigoLevantamento || !encomenda.clienteSnapshot?.email) return;

    emailService.enviarEmailCodigoLevantamento(
        encomenda.clienteSnapshot.email,
        encomenda.clienteSnapshot.nome,
        encomenda.codigoLevantamento,
        supermercado.nome
    ).catch(err => console.error('Erro ao enviar email de levantamento:', err));
}

function emitirNotificacaoNovaEncomenda(encomenda, supermercado) {
    try {
        const io = socketModule.getIO();

        if (encomenda.metodoEntrega === 'levantamento_loja' && encomenda.codigoLevantamento) {
            io.to(`user_${encomenda.clienteId}`).emit('codigo-levantamento', {
                encomendaId: encomenda._id,
                codigo: encomenda.codigoLevantamento,
                mensagem: `O teu código para levantamento no ${supermercado.nome} é: ${encomenda.codigoLevantamento}`
            });
        }

        io.to(`supermarket_${encomenda.supermercadoId}`).emit('nova-encomenda', {
            encomendaId: encomenda._id,
            cliente: encomenda.clienteSnapshot.nome,
            valorTotal: encomenda.valorTotal
        });
        io.emit('notificacao-geral', { message: `Nova encomenda realizada para o supermercado ${supermercado.nome}` });
    } catch (socketErr) {
        console.error('Erro ao emitir socket:', socketErr);
    }
}

/**
 * Valida se um cupão é aplicável a um determinado supermercado e cliente.
 */
orderService.validarCupao = async function (codigo, supermercadoId, clienteId) {
    if (!codigo || !supermercadoId) {
        throw new Error('Código e supermercadoId são obrigatórios.');
    }

    const cupao = await Coupon.findOne({ codigo: codigo.toUpperCase().trim(), ativo: true });
    
    if (!cupao) {
        throw new Error('Cupão inválido ou inativo.');
    }

    const hojeInicio = new Date();
    hojeInicio.setHours(0, 0, 0, 0);

    if (new Date(cupao.prazo) < hojeInicio) {
        throw new Error('Este cupão já expirou.');
    }

    if (cupao.supermercadoId && cupao.supermercadoId.toString() !== supermercadoId.toString()) {
        throw new Error('Este cupão não é válido para este supermercado.');
    }

    if (clienteId) {
        const cliente = await User.Cliente.findById(clienteId);
        const eCupaoPessoal = cupao.origem && cupao.origem !== 'supermercado';
        if (eCupaoPessoal) {
            const cupaoPertenceAoCliente = cupao.clienteId?.toString() === clienteId.toString()
                || cliente?.cupoes?.some(id => id.toString() === cupao._id.toString());

            if (!cliente || !cupaoPertenceAoCliente) {
                throw new Error('Não tens este cupão disponível na tua conta.');
            }
        }

        const jaUsou = await Order.findOne({ 
            clienteId, 
            cupaoId: cupao._id, 
            estado: { $ne: 'cancelada' } 
        });

        if (jaUsou) {
            throw new Error('Este cupão já foi utilizado por si.');
        }
    }

    return { 
        sucesso: true, 
        percentagemDesconto: cupao.percentagemDesconto,
        tipoDesconto: cupao.tipoDesconto || 'percentagem',
        valorDesconto: cupao.valorDesconto || 0,
        cupaoId: cupao._id 
    };
};

orderService.criarEncomenda = async function (clienteId, dadosEncomenda) {
    let { supermercadoId, produtos, metodoEntrega, moradaEntrega, coordenadasEntrega, codigoCupao, origem, metodoPagamento, reservaId } = dadosEncomenda;

    origem = origem || 'online';

    if (origem === 'caixa' && !clienteId) {
        clienteId = await obterOuCriarConsumidorFinal(dadosEncomenda.clienteSnapshot);
    }

    const supermercado = await Supermarket.findOne({ _id: supermercadoId, estadoAprovacao: 'Aprovado' });
    if (!supermercado) throw new Error('Supermercado não encontrado ou não aprovado.');

    // Validação de Raio de Entrega
    if (metodoEntrega === 'entrega_domicilio') {
        if (!coordenadasEntrega || coordenadasEntrega.lat === undefined || coordenadasEntrega.lng === undefined) {
            throw new Error('Coordenadas de entrega são obrigatórias para entrega ao domicílio.');
        }

        const dist = calcularDistancia(
            supermercado.localizacaoGeo.coordinates[1],
            supermercado.localizacaoGeo.coordinates[0],
            coordenadasEntrega.lat,
            coordenadasEntrega.lng
        );

        if (dist > supermercado.raioEntregaKm) {
            throw new Error(`A morada está fora do raio de alcance (${supermercado.raioEntregaKm}km). Distância: ${dist.toFixed(2)}km.`);
        }
    }

    if (!produtos || produtos.length === 0) {
        throw new Error('A encomenda deve ter pelo menos um produto.');
    }

    await orderService.libertarReservasExpiradas({ clienteId });

    const produtoIds = produtos.map(p => p.produtoId);
    const produtosDB = await Product.find({ _id: { $in: produtoIds }, supermercadoId, ativo: true });

    if (produtosDB.length !== produtoIds.length) throw new Error('Um ou mais produtos não estão disponíveis nesta loja.');

    let reservaStock = null;
    if (reservaId) {
        reservaStock = await validarReservaParaEncomenda(reservaId, clienteId, supermercadoId, produtos);
    }

    const produtosEncomenda = [];
    let valorSubtotal = 0;
    let valorTotalIVA = 0;

    for (const item of produtos) {
        const produto = produtosDB.find(p => p._id.toString() === item.produtoId);
        if (!reservaStock && produto.stockDisponivel < item.quantidade) {
            throw new Error(`Stock insuficiente para "${produto.nome}". Disponível: ${produto.stockDisponivel}.`);
        }

        const precoComIVA = produto.preco;
        const taxaIVA = produto.iva || 23;
        const valorIVAUnitario = precoComIVA - (precoComIVA / (1 + taxaIVA / 100));

        produtosEncomenda.push({
            produtoId: produto._id,
            quantidade: item.quantidade,
            precoUnitario: precoComIVA,
            ivaTaxa: taxaIVA
        });

        valorSubtotal += precoComIVA * item.quantidade;
        valorTotalIVA += valorIVAUnitario * item.quantidade;
    }

    let descontoValor = 0;
    let cupaoAplicado = null;
    if (codigoCupao) {
        const cupao = await Coupon.findOne({ codigo: codigoCupao.toUpperCase().trim(), ativo: true });
        
        const hojeInicio = new Date();
        hojeInicio.setHours(0, 0, 0, 0);

        if (cupao && new Date(cupao.prazo) >= hojeInicio && (!cupao.supermercadoId || cupao.supermercadoId.toString() === supermercadoId)) {
            
            // Verificar se o cliente já utilizou este cupão anteriormente numa encomenda não cancelada
            // Ignoramos esta verificação se for o "Consumidor Final" genérico (venda de caixa sem identificação)
            const cliente = await User.Cliente.findById(clienteId);
            if (cliente && cliente.email !== 'consumidor.final@paw.com') {
                const eCupaoPessoal = cupao.origem && cupao.origem !== 'supermercado';
                if (eCupaoPessoal) {
                    const cupaoPertenceAoCliente = cupao.clienteId?.toString() === clienteId.toString()
                        || cliente.cupoes?.some(id => id.toString() === cupao._id.toString());

                    if (!cupaoPertenceAoCliente) {
                        throw new Error('Não tens este cupão disponível na tua conta.');
                    }
                }

                const jaUsou = await Order.findOne({ 
                    clienteId, 
                    cupaoId: cupao._id, 
                    estado: { $ne: 'cancelada' } 
                });

                if (jaUsou) {
                    throw new Error('Este cupão já foi utilizado por si.');
                }
            }

            descontoValor = calcularDescontoCupao(cupao, valorSubtotal);
            cupaoAplicado = cupao;
        }
    }

    const valorProdutosFinal = Math.max(0, valorSubtotal - descontoValor);
    const taxaEntrega = metodoEntrega === 'entrega_domicilio'
        ? (supermercado.custoEntregaPorMetodo?.entrega_domicilio || 0)
        : (supermercado.custoEntregaPorMetodo?.levantamento_loja || 0);

    const valorTotalFinal = valorProdutosFinal + taxaEntrega;

    // Transação atómica: abate de stock + criação da encomenda + remoção de cupão
    const session = await mongoose.startSession();
    session.startTransaction();
    try {
        if (reservaStock) {
            const res = await StockReservation.updateOne(
                { _id: reservaStock._id, estado: 'ativa', expiraEm: { $gt: new Date() } },
                { $set: { estado: 'consumida' } },
                { session }
            );
            if (res.modifiedCount !== 1) throw new Error('A reserva de stock expirou. Tente novamente.');
        } else {
            for (const item of produtos) {
                const res = await Product.findOneAndUpdate(
                    { _id: item.produtoId, stockDisponivel: { $gte: item.quantidade } },
                    { $inc: { stockDisponivel: -item.quantidade } },
                    { session }
                );
                if (!res) throw new Error('Falha no abate de stock.');
            }
        }

        const cliente = await User.findById(clienteId).session(session);
        const novaEncomenda = new Order({
            supermercadoId,
            clienteId,
            produtos: produtosEncomenda,
            valorProdutos: valorProdutosFinal,
            valorTotal: valorTotalFinal,
            valorTotalIVA,
            taxaEntrega,
            metodoPagamento: metodoPagamento || (origem === 'caixa' ? 'defaultpagamento' : 'online'),
            cupaoId: cupaoAplicado?._id,
            descontoValor,
            estado: origem === 'caixa' ? 'confirmada' : 'pendente',
            confirmadaEm: origem === 'caixa' ? new Date() : undefined,
            paga: origem === 'caixa',
            pagaEm: origem === 'caixa' ? new Date() : undefined,
            origem,
            metodoEntrega: metodoEntrega || (origem === 'caixa' ? 'levantamento_loja' : 'levantamento_loja'),
            moradaEntrega: metodoEntrega === 'entrega_domicilio' ? (moradaEntrega || cliente.morada) : undefined,
            coordenadasEntrega: metodoEntrega === 'entrega_domicilio' ? coordenadasEntrega : undefined,
            faturaNumero: origem === 'caixa' ? await gerarNumeroFatura(supermercadoId) : undefined,
            faturaData: origem === 'caixa' ? new Date() : undefined,
            clienteSnapshot: {
                nome: cliente.nome, nif: cliente.nif, morada: cliente.morada, email: cliente.email, telefone: cliente.telefone
            }
        });

        const guardada = await novaEncomenda.save({ session });
        if (cupaoAplicado) await User.findByIdAndUpdate(clienteId, { $pull: { cupoes: cupaoAplicado._id } }, { session });

        // Gerar código de levantamento se for levantamento em loja
        if (guardada.metodoEntrega === 'levantamento_loja' && deveConfirmarSemStripe(guardada)) {
            guardada.codigoLevantamento = gerarCodigoLevantamento();
            await guardada.save({ session });
            enviarEmailCodigoLevantamento(guardada, supermercado);
        }

        await session.commitTransaction();

        if (deveConfirmarSemStripe(guardada)) {
            emitirNotificacaoNovaEncomenda(guardada, supermercado);
        }

        return guardada;
    } catch (err) {
        await session.abortTransaction();
        throw err;
    } finally {
        session.endSession();
    }
};

orderService.cancelarEncomenda = async function (encomenda) {
    if (!['pendente', 'em_preparacao', 'confirmada'].includes(encomenda.estado)) {
        throw new Error('Cancelamento não permitido neste estado.');
    }

    // Regra dos 5 minutos após FAZER a encomenda (criadoEm)
    const agora = new Date();
    const dataCriacao = new Date(encomenda.criadoEm);
    const diffMinutos = (agora - dataCriacao) / (1000 * 60);

    if (diffMinutos > 5) {
        throw new Error('Já passaram mais de 5 minutos desde que realizou a encomenda. Não é possível cancelar.');
    }

    await orderService.reporStock(encomenda.produtos);

    // Se a encomenda tinha um cupão, devolvê-lo ao cliente
    if (encomenda.cupaoId && encomenda.clienteId) {
        await User.findByIdAndUpdate(encomenda.clienteId, {
            $addToSet: { cupoes: encomenda.cupaoId } // Usa $addToSet para evitar duplicados acidentais
        });
    }

    const cupaoDevolucao = await orderService.atribuirCupaoCancelamentoSeAplicavel(encomenda);

    encomenda.estado = 'cancelada';
    const guardada = await encomenda.save();

    // Notificar o supermercado que a encomenda foi cancelada
    try {
        const socketModule = require('../config/socket');
        const io = socketModule.getIO();
        io.to(`supermarket_${encomenda.supermercadoId}`).emit('encomenda-cancelada', {
            encomendaId: encomenda._id,
            mensagem: `A encomenda de ${encomenda.clienteSnapshot.nome} foi cancelada pelo cliente.`
        });

        if (cupaoDevolucao && encomenda.clienteId) {
            io.to(`user_${encomenda.clienteId}`).emit('status-encomenda', {
                encomendaId: encomenda._id,
                novoEstado: 'cancelada',
                cupaoId: cupaoDevolucao._id,
                mensagem: MENSAGEM_CUPAO_DEVOLUCAO
            });
        }
    } catch (socketErr) {
        console.error('Erro ao emitir socket de cancelamento:', socketErr);
    }

    return guardada;
};

orderService.anularEncomendaPorFalhaPagamento = async function (encomenda) {
    if (!encomenda || encomenda.estado === 'cancelada') return encomenda;

    if (!['pendente', 'confirmada', 'em_preparacao'].includes(encomenda.estado)) {
        throw new Error('Não é possível anular esta encomenda por falha de pagamento.');
    }

    await orderService.reporStock(encomenda.produtos);
    encomenda.estado = 'cancelada';
    return encomenda.save();
};

orderService.confirmarPagamento = async function (encomenda) {
    if (['em_preparacao', 'confirmada', 'em_entrega', 'aguarda_validacao', 'entregue'].includes(encomenda.estado)) {
        return encomenda;
    }

    if (encomenda.estado !== 'pendente') {
        throw new Error('Esta encomenda não está disponível para confirmação de pagamento.');
    }

    encomenda.estado = 'em_preparacao';
    encomenda.confirmadaEm = new Date();
    encomenda.paga = true;
    encomenda.pagaEm = new Date();

    // Gerar fatura automaticamente após confirmação de pagamento
    if (!encomenda.faturaNumero) {
        encomenda.faturaNumero = await gerarNumeroFatura(encomenda.supermercadoId);
        encomenda.faturaData = new Date();
    }

    const supermercado = await Supermarket.findById(encomenda.supermercadoId);
    if (encomenda.metodoEntrega === 'levantamento_loja' && !encomenda.codigoLevantamento) {
        encomenda.codigoLevantamento = gerarCodigoLevantamento();
        if (supermercado) {
            enviarEmailCodigoLevantamento(encomenda, supermercado);
        }
    }

    const guardada = await encomenda.save();
    if (supermercado) {
        emitirNotificacaoNovaEncomenda(guardada, supermercado);
    }

    return guardada;
};

orderService.confirmarPagamentoStripe = async function (paymentIntentId) {
    const encomenda = await Order.findOne({ stripePaymentId: paymentIntentId });
    if (!encomenda) {
        throw new Error('Encomenda não encontrada para este pagamento.');
    }

    return orderService.confirmarPagamento(encomenda);
};

orderService.anularEncomendaPorPaymentIntent = async function (paymentIntentId) {
    const encomenda = await Order.findOne({ stripePaymentId: paymentIntentId });
    if (!encomenda) return null;

    return orderService.anularEncomendaPorFalhaPagamento(encomenda);
};

orderService.confirmarRececaoCliente = async function (encomenda) {
    if (encomenda.estado !== 'aguarda_validacao') {
        throw new Error('Encomenda não disponível para confirmação de receção.');
    }
    return orderService.marcarComoEntregue(encomenda);
};

orderService.marcarComoEntregue = async function (encomenda) {
    const jaEstavaEntregue = encomenda.estado === 'entregue';

    encomenda.estado = 'entregue';
    if (!encomenda.paga && encomenda.metodoPagamento === 'defaultpagamento') {
        encomenda.paga = true;
        encomenda.pagaEm = new Date();
    }
    const guardada = await encomenda.save();

    if (!jaEstavaEntregue) {
        await atribuirCupoesFidelidade(encomenda.clienteId);
    }

    return guardada;
};

orderService.listarEncomendasCliente = async function (clienteId) {
    return Order.find({ clienteId })
        .populate('supermercadoId', 'nome localizacao')
        .populate({
            path: 'produtos.produtoId',
            select: 'nome imagem'
        })
        .sort({ criadoEm: -1 });
};

orderService.obterEstatisticasCliente = async function (clienteId) {
    const stats = await Order.aggregate([
        { $match: { clienteId: new mongoose.Types.ObjectId(clienteId) } },
        {
            $facet: {
                total: [{ $count: 'count' }],
                maisComprados: [
                    { $unwind: '$produtos' },
                    { $group: { _id: '$produtos.produtoId', total: { $sum: '$produtos.quantidade' } } },
                    { $sort: { total: -1 } },
                    { $limit: 5 },
                    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'info' } },
                    { $unwind: '$info' },
                    { $project: { nome: '$info.nome', imagem: '$info.imagem', totalQuantidade: '$total' } }
                ]
            }
        }
    ]);

    const fidelidade = await calcularProgressoFidelidade(clienteId);

    return {
        totalEncomendas: stats[0].total[0]?.count || 0,
        produtosMaisComprados: stats[0].maisComprados,
        fidelidade
    };
};

function calcularDescontoCupao(cupao, subtotal) {
    if (cupao.tipoDesconto === 'valor') {
        return Math.min(subtotal, cupao.valorDesconto || 0);
    }

    return (subtotal * (cupao.percentagemDesconto || 0)) / 100;
}

async function calcularTotalEntregueCliente(clienteId) {
    const resultado = await Order.aggregate([
        {
            $match: {
                clienteId: new mongoose.Types.ObjectId(clienteId),
                estado: 'entregue'
            }
        },
        {
            $group: {
                _id: null,
                total: { $sum: '$valorTotal' }
            }
        }
    ]);

    return resultado[0]?.total || 0;
}

async function calcularProgressoFidelidade(clienteId) {
    const totalGasto = await calcularTotalEntregueCliente(clienteId);
    const cupoesGanhos = Math.floor(totalGasto / VALOR_PATAMAR_FIDELIDADE);
    const progressoAtual = totalGasto % VALOR_PATAMAR_FIDELIDADE;

    return {
        totalGasto,
        patamar: VALOR_PATAMAR_FIDELIDADE,
        valorCupao: VALOR_CUPAO_FIDELIDADE,
        cupoesGanhos,
        progressoAtual,
        faltam: VALOR_PATAMAR_FIDELIDADE - progressoAtual,
        percentagem: Math.min(100, (progressoAtual / VALOR_PATAMAR_FIDELIDADE) * 100)
    };
}

async function atribuirCupoesFidelidade(clienteId) {
    if (!clienteId) return;

    const fidelidade = await calcularProgressoFidelidade(clienteId);
    const cupoesJaCriados = await Coupon.countDocuments({
        clienteId,
        origem: 'fidelidade'
    });

    const cupoesEmFalta = fidelidade.cupoesGanhos - cupoesJaCriados;
    if (cupoesEmFalta <= 0) return;

    const prazo = new Date();
    prazo.setMonth(prazo.getMonth() + 6);

    for (let i = 0; i < cupoesEmFalta; i++) {
        const codigo = `FID${Date.now()}${Math.floor(Math.random() * 1000)}`;
        const cupao = await Coupon.create({
            codigo,
            tipoDesconto: 'valor',
            valorDesconto: VALOR_CUPAO_FIDELIDADE,
            origem: 'fidelidade',
            clienteId,
            prazo
        });

        await User.findByIdAndUpdate(clienteId, { $addToSet: { cupoes: cupao._id } });
    }
}

orderService.atribuirCupaoCancelamentoSeAplicavel = async function (encomenda) {
    if (!encomenda.clienteId || !encomenda.paga || encomenda.cupaoDevolucaoId) return null;

    const prazo = new Date();
    prazo.setMonth(prazo.getMonth() + MESES_VALIDADE_CUPAO_CANCELAMENTO);

    const codigo = `DEVOLUCAO_${encomenda._id.toString().slice(-6).toUpperCase()}${Date.now().toString().slice(-4)}`;
    const cupao = await Coupon.create({
        codigo,
        tipoDesconto: 'valor',
        valorDesconto: Number(encomenda.valorTotal.toFixed(2)),
        origem: 'cancelamento',
        clienteId: encomenda.clienteId,
        prazo
    });

    await User.findByIdAndUpdate(encomenda.clienteId, { $addToSet: { cupoes: cupao._id } });
    encomenda.cupaoDevolucaoId = cupao._id;
    await encomenda.save();

    if (encomenda.clienteSnapshot?.email) {
        emailService.enviarEmailCupaoDevolucao(
            encomenda.clienteSnapshot.email,
            encomenda.clienteSnapshot.nome,
            cupao.codigo,
            cupao.valorDesconto,
            prazo
        ).catch(err => console.error('Erro ao enviar email de cupão de devolução:', err));
    }

    return cupao;
};

async function cancelarReservasAtivasCliente(clienteId, supermercadoId) {
    const reservas = await StockReservation.find({ clienteId, supermercadoId, estado: 'ativa' });
    for (const reserva of reservas) {
        await libertarReserva(reserva, 'cancelada');
    }
}

async function libertarReserva(reserva, estadoFinal) {
    if (reserva.estado !== 'ativa') return reserva;

    const session = await mongoose.startSession();
    session.startTransaction();
    try {
        const atualizada = await StockReservation.findOneAndUpdate(
            { _id: reserva._id, estado: 'ativa' },
            { $set: { estado: estadoFinal } },
            { session, new: true }
        );

        if (atualizada) {
            for (const item of atualizada.produtos) {
                await Product.findByIdAndUpdate(
                    item.produtoId,
                    { $inc: { stockDisponivel: item.quantidade } },
                    { session }
                );
            }
        }

        await session.commitTransaction();
        return atualizada || reserva;
    } catch (err) {
        await session.abortTransaction();
        throw err;
    } finally {
        session.endSession();
    }
}

async function validarReservaParaEncomenda(reservaId, clienteId, supermercadoId, produtos) {
    if (!mongoose.Types.ObjectId.isValid(reservaId)) {
        throw new Error('Reserva de stock inválida.');
    }

    const reserva = await StockReservation.findOne({
        _id: reservaId,
        clienteId,
        supermercadoId,
        estado: 'ativa',
        expiraEm: { $gt: new Date() }
    });

    if (!reserva) {
        throw new Error('A reserva de stock expirou. Tente finalizar novamente.');
    }

    if (!mesmosProdutosReserva(reserva.produtos, produtos)) {
        throw new Error('A reserva de stock não corresponde ao carrinho atual.');
    }

    return reserva;
}

function mesmosProdutosReserva(produtosReserva, produtosEncomenda) {
    const normalizar = (itens) => itens
        .map(item => `${item.produtoId.toString()}:${Number(item.quantidade)}`)
        .sort()
        .join('|');

    return normalizar(produtosReserva) === normalizar(produtosEncomenda);
}

function calcularDistancia(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

module.exports = orderService;
