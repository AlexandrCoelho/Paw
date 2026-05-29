@startuml
title Diagrama de Atividades - Fluxo de Encomenda Online

start

:Cliente consulta produtos;
:Adiciona produtos ao carrinho;
:Seleciona supermercado;
:Aplica cupão, se disponível;
:Escolhe método de entrega;

if (Entrega ao domicílio?) then (Sim)
    :Seleciona morada e localização no mapa;
    :Sistema valida raio de entrega;
    if (Morada dentro do raio?) then (Sim)
        :Prossegue para checkout;
    else (Não)
        :Apresenta erro ao cliente;
        stop
    endif
else (Não)
    :Seleciona levantamento em loja;
endif

:Sistema cria reserva temporária de stock;

if (Stock disponível?) then (Sim)
    :Reserva fica ativa;
else (Não)
    :Apresenta erro de stock;
    stop
endif

:Cliente confirma encomenda;
:Sistema cria encomenda;

if (Pagamento online?) then (Sim)
    :Sistema cria PaymentIntent no Stripe;
    :Cliente realiza pagamento;

    if (Pagamento confirmado?) then (Sim)
        :Encomenda fica confirmada;
    else (Não)
        :Cancela encomenda;
        :Liberta reserva de stock;
        stop
    endif
else (Não)
    :Encomenda fica pendente/confirmada conforme método;
endif

if (Entrega ao domicílio?) then (Sim)
    :Supermercado prepara encomenda;
    :Estafeta aceita entrega;
    :Estado passa para em_entrega;
    :Estafeta confirma entrega física;
    :Estado passa para aguarda_validacao;
    :Cliente confirma receção;
    :Estado passa para entregue;
else (Levantamento)
    :Sistema gera código de levantamento;
    :Cliente apresenta código na loja;
    :Supermercado valida código;
    :Estado passa para entregue;
endif

:Sistema atualiza estatísticas;
:Sistema pode gerar cupões de fidelização;
:Sistema envia notificações/emails;

stop
@enduml