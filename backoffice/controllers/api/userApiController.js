const User = require('../../models/UserModel');
const Coupon = require('../../models/CupomModel');
const Order = require('../../models/OrderModel');
const orderService = require('../../services/orderService');

const userApiController = {};

userApiController.obterEstatisticas = async function (req, res) {
    try {
        const clienteId = req.user.id;
        const stats = await orderService.obterEstatisticasCliente(clienteId);
        res.json({ sucesso: true, stats });
    } catch (err) {
        res.status(500).json({ sucesso: false, erro: err.message });
    }
};

userApiController.atualizarPerfil = async function (req, res) {
    try {
        if (req.user.id !== req.userPerfil._id.toString()) {
            return res.status(403).json({ sucesso: false, erro: 'Sem permissão para editar este perfil.' });
        }

        const camposPermitidos = ['nome', 'telefone', 'nif', 'morada', 'supermercadoFavorito'];
        const updates = {};
        for (const campo of camposPermitidos) {
            if (req.body[campo] !== undefined) {
                updates[campo] = req.body[campo];
            }
        }

        if (updates.supermercadoFavorito === '') {
            updates.supermercadoFavorito = null;
        }

        // Atualizar usando o documento já carregado
        Object.assign(req.userPerfil, updates);
        const user = await req.userPerfil.save();

        const userObj = user.toObject();
        delete userObj.password;

        res.json({ sucesso: true, user: userObj });
    } catch (err) {
        res.status(400).json({ sucesso: false, erro: err.message });
    }

};
userApiController.meusCupoes = async function (req, res) {
    try {
        const cliente = await User.Cliente.findById(req.user.id).select('role cupoes');

        if (!cliente || cliente.role !== 'clientes') {
            return res.status(404).json({ sucesso: false, erro: 'Cliente não encontrado.' });
        }

        const agora = new Date();
        agora.setHours(0, 0, 0, 0);
        const cupoesIds = (cliente.cupoes || []).filter(Boolean);

        const cupoesCliente = await Coupon.find({
            $or: [
                { _id: { $in: cupoesIds } },
                { clienteId: req.user.id }
            ]
        })
            .populate('supermercadoId', 'nome localizacao');

        if (cupoesCliente.length === 0) {
            return res.json({ sucesso: true, cupoes: [] });
        }

        const todosCupoesIds = cupoesCliente.map(c => c._id);

        const cupoesUsados = await Order.find({
            clienteId: req.user.id,
            cupaoId: { $in: todosCupoesIds },
            estado: { $ne: 'cancelada' }
        }).select('cupaoId');
        const idsUsados = new Set(cupoesUsados.filter(o => o.cupaoId).map(o => o.cupaoId.toString()));

        const cupoes = cupoesCliente
            .filter(c => c.ativo && c.prazo >= agora && !idsUsados.has(c._id.toString()))
            .map(c => ({
            _id: c._id,
            codigo: c.codigo,
            tipoDesconto: c.tipoDesconto || 'percentagem',
            percentagemDesconto: c.percentagemDesconto,
            valorDesconto: c.valorDesconto || 0,
            origem: c.origem || 'supermercado',
            supermercadoId: c.supermercadoId?._id?.toString() || null,
            supermercado: c.supermercadoId?.nome || null,
            sLocalizacao: c.supermercadoId?.localizacao || null,
            prazo: c.prazo,
            ativo: c.ativo,
            expirado: c.prazo < agora
        }));

        res.json({ sucesso: true, cupoes });
    } catch (err) {
        res.status(500).json({ sucesso: false, erro: err.message });
    }
};

module.exports = userApiController;
