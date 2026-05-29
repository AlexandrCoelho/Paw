@startuml
skinparam style strictuml
skinparam BoxPadding 10
skinparam ParticipantPadding 10

actor "Cliente\n(Utilizador)" as Cliente

box "Frontoffice (Angular SPA)" #E1D5E7
    participant "view : HTML_Template" as View
    participant "component : Component" as Comp
    participant "serviceF : Angular_Service" as ServiceF
end box

box "Backoffice / API REST (Node.js)" #DAE8FC
    participant "router : Express_Router" as Router
    participant "controller : Controller" as Ctrl
    participant "serviceB : Backend_Service" as ServiceB
    participant "model : Mongoose_Model" as Model
end box

database "database : MongoDB" as DB #D5E8D4

Cliente -> View : Interage com a UI (ex: submete formulário)
activate View
View -> Comp : Dispara Evento / Binding
activate Comp
Comp -> ServiceF : chamarMetodo(dadosDTO)
activate ServiceF
ServiceF -> Router : Pedido HTTP (POST /api/...) [Inclui JWT]
activate Router

Router -> Ctrl : encaminharPedido(req, res)
activate Ctrl
Ctrl -> ServiceB : executarLogicaNegocio(dados)
activate ServiceB
ServiceB -> Model : novoDocumento(dados)
activate Model
Model -> DB : Envia comando de escrita/leitura
activate DB
DB --> Model : Retorna documento persistido
deactivate DB
Model --> ServiceB : Retorna Instância do Modelo
deactivate Model
ServiceB --> Ctrl : Retorna resultado do processamento
deactivate ServiceB
Ctrl --> ServiceF : Resposta HTTP (JSON + Status 201)
deactivate Ctrl
deactivate Router

ServiceF --> Comp : Emite Observable (dados recebidos)
deactivate ServiceF
Comp -> View : Atualiza propriedades (Property Binding)
deactivate Comp
View --> Cliente : Apresenta feedback visual de sucesso
deactivate View

@enduml@startuml
skinparam style strictuml
skinparam BoxPadding 10
skinparam ParticipantPadding 10

actor "Cliente\n(Utilizador)" as Cliente

box "Frontoffice (Angular SPA)" #E1D5E7
    participant "view : HTML_Template" as View
    participant "component : Component" as Comp
    participant "serviceF : Angular_Service" as ServiceF
end box

box "Backoffice / API REST (Node.js)" #DAE8FC
    participant "router : Express_Router" as Router
    participant "controller : Controller" as Ctrl
    participant "serviceB : Backend_Service" as ServiceB
    participant "model : Mongoose_Model" as Model
end box

database "database : MongoDB" as DB #D5E8D4

Cliente -> View : Interage com a UI (ex: submete formulário)
activate View
View -> Comp : Dispara Evento / Binding
activate Comp
Comp -> ServiceF : chamarMetodo(dadosDTO)
activate ServiceF
ServiceF -> Router : Pedido HTTP (POST /api/...) [Inclui JWT]
activate Router

Router -> Ctrl : encaminharPedido(req, res)
activate Ctrl
Ctrl -> ServiceB : executarLogicaNegocio(dados)
activate ServiceB
ServiceB -> Model : novoDocumento(dados)
activate Model
Model -> DB : Envia comando de escrita/leitura
activate DB
DB --> Model : Retorna documento persistido
deactivate DB
Model --> ServiceB : Retorna Instância do Modelo
deactivate Model
ServiceB --> Ctrl : Retorna resultado do processamento
deactivate ServiceB
Ctrl --> ServiceF : Resposta HTTP (JSON + Status 201)
deactivate Ctrl
deactivate Router

ServiceF --> Comp : Emite Observable (dados recebidos)
deactivate ServiceF
Comp -> View : Atualiza propriedades (Property Binding)
deactivate Comp
View --> Cliente : Apresenta feedback visual de sucesso
deactivate View

@endum@startuml
skinparam style strictuml
skinparam BoxPadding 10
skinparam ParticipantPadding 10

actor "Cliente\n(Utilizador)" as Cliente

box "Frontoffice (Angular SPA)" #E1D5E7
    participant "view : HTML_Template" as View
    participant "component : Component" as Comp
    participant "serviceF : Angular_Service" as ServiceF
end box

box "Backoffice / API REST (Node.js)" #DAE8FC
    participant "router : Express_Router" as Router
    participant "controller : Controller" as Ctrl
    participant "serviceB : Backend_Service" as ServiceB
    participant "model : Mongoose_Model" as Model
end box

database "database : MongoDB" as DB #D5E8D4

Cliente -> View : Interage com a UI (ex: submete formulário)
activate View
View -> Comp : Dispara Evento / Binding
activate Comp
Comp -> ServiceF : chamarMetodo(dadosDTO)
activate ServiceF
ServiceF -> Router : Pedido HTTP (POST /api/...) [Inclui JWT]
activate Routelr

Router -> Ctrl : encaminharPedido(req, res)
activate Ctrl
Ctrl -> ServiceB : executarLogicaNegocio(dados)
activate ServiceB
ServiceB -> Model : novoDocumento(dados)
activate Model
Model -> DB : Envia comando de escrita/leitura
activate DB
DB --> Model : Retorna documento persistido
deactivate DB
Model --> ServiceB : Retorna Instância do Modelo
deactivate Model
ServiceB --> Ctrl : Retorna resultado do processamento
deactivate ServiceB
Ctrl --> ServiceF : Resposta HTTP (JSON + Status 201)
deactivate Ctrl
deactivate Router

ServiceF --> Comp : Emite Observable (dados recebidos)
deactivate ServiceF
Comp -> View : Atualiza propriedades (Property Binding)
deactivate Comp
View --> Cliente : Apresenta feedback visual de sucesso
deactivate View

@enduml