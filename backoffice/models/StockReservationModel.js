const mongoose = require('mongoose');

const StockReservationItemSchema = new mongoose.Schema({
    produtoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    quantidade: { type: Number, required: true, min: 1 }
}, { _id: false });

const StockReservationSchema = new mongoose.Schema({
    clienteId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    supermercadoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Supermarket', required: true },
    produtos: {
        type: [StockReservationItemSchema],
        validate: [function (arr) { return arr.length > 0; }, 'A reserva deve ter pelo menos um produto']
    },
    estado: {
        type: String,
        enum: ['ativa', 'consumida', 'expirada', 'cancelada'],
        default: 'ativa'
    },
    expiraEm: { type: Date, required: true },
    criadoEm: { type: Date, default: Date.now }
});

StockReservationSchema.index({ clienteId: 1, estado: 1, expiraEm: 1 });
StockReservationSchema.index({ expiraEm: 1, estado: 1 });

module.exports = mongoose.model('StockReservation', StockReservationSchema);
