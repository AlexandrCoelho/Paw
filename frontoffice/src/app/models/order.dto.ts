export interface OrderItemDTO {
  produtoId:
    | {
        _id: string;
        nome: string;
        imagem: string;
        preco?: number;
      }
    | string;
  quantidade: number;
  precoUnitario: number;
}

export interface OrderDTO {
  _id: string;
  supermercadoId: {
    _id: string;
    nome: string;
    localizacao: string;
  };
  clienteId: string;
  estafetaId?: {
    nome: string;
    telefone: string;
  };
  produtos: OrderItemDTO[];
  valorTotal: number;
  estado: 'pendente' | 'confirmada' | 'em_preparacao' | 'em_entrega' | 'aguarda_validacao' | 'entregue' | 'cancelada';
  metodoPagamento?: 'defaultpagamento' | 'multibanco' | 'cartao' | 'online';
  paga?: boolean;
  pagaEm?: string;
  metodoEntrega: 'levantamento_loja' | 'entrega_domicilio';
  moradaEntrega?: string;
  coordenadasEntrega?: { lat: number; lng: number };
  codigoLevantamento?: string;
  confirmadaEm?: string;
  criadoEm: string;
}

export interface OrderResponseDTO {
  encomenda: OrderDTO;
}

export interface OrdersResponseDTO {
  encomendas: OrderDTO[];
}
