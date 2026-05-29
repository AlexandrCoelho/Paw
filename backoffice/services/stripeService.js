const config = require('../config/config');
const stripe = require('stripe')(config.STRIPE_SECRET_KEY);

const stripeService = {};

/**
 * Cria um PaymentIntent com o método Multibanco via Stripe.
 * 
 * O Multibanco é um método de pagamento por referência bancária, muito usado em Portugal.
 * O Stripe gera uma entidade, referência e montante que o cliente usa para pagar
 * num ATM ou homebanking.
 * 
 * @param {Object} encomenda - A encomenda guardada na BD (com _id e valorTotal)
 * @returns {Object} - Dados do PaymentIntent (clientSecret + dados Multibanco)
 */
stripeService.criarPagamentoMultibanco = async function (encomenda) {
    // Montante em cêntimos (Stripe trabalha sempre em cêntimos)
    const montanteCentimos = Math.round(encomenda.valorTotal * 100);

    const paymentIntent = await stripe.paymentIntents.create({
        amount: montanteCentimos,
        currency: 'eur',
        payment_method_types: ['multibanco'],
        metadata: {
            encomendaId: encomenda._id.toString(),
            clienteId: encomenda.clienteId.toString(),
            supermercadoId: encomenda.supermercadoId.toString()
        }
    });

    return {
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id
    };
};

/**
 * Cria um PaymentIntent para pagamento com Cartão via Stripe.
 * 
 * @param {Object} encomenda - A encomenda guardada na BD
 * @returns {Object} - Dados do PaymentIntent (clientSecret + paymentIntentId)
 */
stripeService.criarPagamentoCartao = async function (encomenda) {
    const montanteCentimos = Math.round(encomenda.valorTotal * 100);

    const paymentIntent = await stripe.paymentIntents.create({
        amount: montanteCentimos,
        currency: 'eur',
        payment_method_types: ['card'],
        metadata: {
            encomendaId: encomenda._id.toString(),
            clienteId: encomenda.clienteId.toString(),
            supermercadoId: encomenda.supermercadoId.toString()
        }
    });

    return {
        clientSecret: paymentIntent.client_secret,
        paymentIntentId: paymentIntent.id
    };
};

stripeService.construirEventoWebhook = function (payload, signature) {
    if (config.STRIPE_WEBHOOK_SECRET) {
        return stripe.webhooks.constructEvent(payload, signature, config.STRIPE_WEBHOOK_SECRET);
    }

    return JSON.parse(payload.toString());
};

module.exports = stripeService;
