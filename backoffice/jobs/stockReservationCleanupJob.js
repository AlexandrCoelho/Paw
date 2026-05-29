const orderService = require('../services/orderService');

function startStockReservationCleanupJob() {
    setInterval(function () {
        orderService.libertarReservasExpiradas()
            .catch(err => console.error('Erro ao libertar reservas de stock expiradas:', err));
    }, 60 * 1000);
}

module.exports = { startStockReservationCleanupJob };
