const orderService = require('../../services/orderService');
const stripeService = require('../../services/stripeService');
const config = require('../../config/config');

const orderApiController = {};

/**
 * POST /api/orders
 * Criar uma nova encomenda.
 * Body: { supermercadoId, produtos: [{ produtoId, quantidade }], metodoEntrega, moradaEntrega, coordenadasEntrega }
 */
orderApiController.criarEncomenda = async function (req, res) {
    try {
        const clienteId = req.user.id;
        const encomenda = await orderService.criarEncomenda(clienteId, req.body);

        // Se o método de pagamento for Stripe (Multibanco ou Cartão)
        if (req.body.metodoPagamento === 'multibanco' || req.body.metodoPagamento === 'cartao') {
            let pagamento;
            try {
                if (req.body.metodoPagamento === 'multibanco') {
                    pagamento = await stripeService.criarPagamentoMultibanco(encomenda);
                } else {
                    pagamento = await stripeService.criarPagamentoCartao(encomenda);
                }
            } catch (pagamentoErr) {
                await orderService.anularEncomendaPorFalhaPagamento(encomenda);
                throw pagamentoErr;
            }

            // Guardar o paymentIntentId no pedido para referência, sem confirmar a encomenda aqui.
            encomenda.stripePaymentId = pagamento.paymentIntentId;
            await encomenda.save();

            return res.status(201).json({
                sucesso: true,
                encomenda,
                stripe: {
                    clientSecret: pagamento.clientSecret,
                    paymentIntentId: pagamento.paymentIntentId
                }
            });
        }

        res.status(201).json({ sucesso: true, encomenda });
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }
};

/**
 * POST /api/orders/stripe-webhook
 * Confirma pagamentos Stripe reais. Esta rota não usa autenticação JWT.
 */
orderApiController.stripeWebhook = async function (req, res) {
    try {
        const event = stripeService.construirEventoWebhook(req.body, req.headers['stripe-signature']);
        const paymentIntent = event.data?.object;

        if (event.type === 'payment_intent.succeeded' && paymentIntent?.id) {
            await orderService.confirmarPagamentoStripe(paymentIntent.id);
        }

        if ((event.type === 'payment_intent.payment_failed' || event.type === 'payment_intent.canceled') && paymentIntent?.id) {
            await orderService.anularEncomendaPorPaymentIntent(paymentIntent.id);
        }

        res.json({ received: true });
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }
};

/**
 * POST /api/orders/reservas
 * Reserva stock durante alguns minutos para o checkout.
 */
orderApiController.criarReservaStock = async function (req, res) {
    try {
        const reserva = await orderService.criarReservaStock(req.user.id, req.body);
        res.status(201).json({
            sucesso: true,
            reserva: {
                _id: reserva._id,
                expiraEm: reserva.expiraEm
            }
        });
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }
};

/**
 * DELETE /api/orders/reservas/:reservaId
 * Cancela uma reserva ativa e devolve stock.
 */
orderApiController.cancelarReservaStock = async function (req, res) {
    try {
        await orderService.cancelarReservaStock(req.user.id, req.params.reservaId);
        res.json({ sucesso: true });
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }
};

/**
 * GET /api/orders
 * Listar encomendas do cliente autenticado.
 */
orderApiController.listarEncomendas = async function (req, res) {
    try {
        const clienteId = req.user.id;
        const encomendas = await orderService.listarEncomendasCliente(clienteId);
        res.json({ sucesso: true, encomendas });
    } catch (err) {
        res.status(500).json({ sucesso: false, erro: err.message });
    }
};

/**
 * GET /api/orders/:id
 * Obter detalhes de uma encomenda.
 */
orderApiController.obterEncomenda = async function (req, res) {
    try {
        const encomenda = await req.encomenda.populate([
            { path: 'supermercadoId', select: 'nome localizacao' },
            { path: 'produtos.produtoId', select: 'nome imagem' },
            { path: 'estafetaId', select: 'nome telefone' }
        ]);
        res.json({ sucesso: true, encomenda });
    } catch (err) {
        res.status(500).json({ sucesso: false, erro: err.message });
    }
};

/**
 * POST /api/orders/:id/cancelar
 * Cancelar uma encomenda (regra dos 5 minutos após confirmação).
 */
orderApiController.cancelarEncomenda = async function (req, res) {
    try {
        const encomenda = await orderService.cancelarEncomenda(req.encomenda);
        res.json({ sucesso: true, encomenda });
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }
};

/**
 * POST /api/orders/:id/confirmar-rececao
 * O cliente confirma que recebeu a encomenda.
 */
orderApiController.confirmarRececao = async function (req, res) {
    try {
        const encomenda = await orderService.confirmarRececaoCliente(req.encomenda);
        res.json({ sucesso: true, message: 'Receção confirmada com sucesso.', encomenda });
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }
};

/**
 * POST /api/orders/validar-cupao
 * Valida um cupão para o supermercado atual.
 */
orderApiController.validarCupao = async function (req, res) {
    try {
        const clienteId = req.user.id;
        const { codigo, supermercadoId } = req.body;

        const resultado = await orderService.validarCupao(codigo, supermercadoId, clienteId);
        res.json(resultado);
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }
};

/**
 * GET /api/orders/:id/fatura
 * Gera a fatura em HTML para visualização/impressão pelo cliente.
 */
orderApiController.downloadFatura = async function (req, res) {
    try {
        const OrderModel = require('../../models/OrderModel');
        const SupermarketModel = require('../../models/SupermarketModel');

        const encomenda = await OrderModel.findById(req.encomenda._id).populate('produtos.produtoId');
        if (!encomenda.faturaNumero) {
            return res.status(400).send('A fatura ainda não foi gerada para esta encomenda.');
        }

        const supermercado = await SupermarketModel.findById(encomenda.supermercadoId).populate('userId');

        res.render('supermercado/fatura', {
            title: `Fatura ${encomenda.faturaNumero}`,
            encomenda,
            supermercado,
            layout: false // Não usar o layout padrão do backoffice
        });
    } catch (err) {
        res.status(500).send('Erro ao gerar a fatura: ' + err.message);
    }
};

/**
 * POST /api/orders/simular-pagamento-sucesso
 * Endpoint de TESTE para simular o sucesso de um pagamento Stripe (Multibanco/Cartão)
 * sem precisar de webhooks reais ou do Stripe CLI.
 */
orderApiController.simularPagamentoSucesso = async function (req, res) {
    try {
        const { paymentIntentId } = req.body;
        if (!paymentIntentId) {
            return res.status(400).json({ sucesso: false, erro: 'paymentIntentId é obrigatório.' });
        }

        await orderService.confirmarPagamentoStripe(paymentIntentId);
        
        res.json({ 
            sucesso: true, 
            mensagem: 'Pagamento simulado com sucesso. A encomenda foi confirmada.' 
        });
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }
};

/**
 * GET /api/orders/stripe-config
 * Devolve a chave pública do Stripe para o frontend.
 */
orderApiController.stripeConfig = async function (req, res) {
    res.json({ publishableKey: config.STRIPE_PUBLISHABLE_KEY });
};

module.exports = orderApiController;
