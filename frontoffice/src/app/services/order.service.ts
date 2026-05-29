import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { OrderDTO, OrderResponseDTO, OrdersResponseDTO } from '../models/order.dto';
import { Order } from '../models/order';
import { API_URL, formatImageUrl } from '../app.config';

@Injectable({
  providedIn: 'root',
})
export class OrderService {
  private endpoint = `${API_URL}/orders`;

  constructor(private http: HttpClient) {}

  criarEncomenda(dados: {
    supermercadoId: string;
    produtos: { produtoId: string; quantidade: number }[];
    metodoEntrega?: string;
    metodoPagamento: string;
    moradaEntrega?: string;
    codigoCupao?: string;
    coordenadasEntrega?: { lat: number; lng: number };
    reservaId?: string;
  }): Observable<{ encomenda: Order; stripe?: { clientSecret: string; paymentIntentId: string } }> {
    return this.http
      .post<OrderResponseDTO & { stripe?: { clientSecret: string; paymentIntentId: string } }>(this.endpoint, dados)
      .pipe(map((res) => ({
        encomenda: new Order(this.formatOrder(res.encomenda)),
        stripe: res.stripe
      })));
  }

  criarReservaStock(dados: {
    supermercadoId: string;
    produtos: { produtoId: string; quantidade: number }[];
  }): Observable<{ _id: string; expiraEm: string }> {
    return this.http
      .post<{ sucesso: boolean; reserva: { _id: string; expiraEm: string } }>(`${this.endpoint}/reservas`, dados)
      .pipe(map((res) => res.reserva));
  }

  cancelarReservaStock(reservaId: string): Observable<{ sucesso: boolean }> {
    return this.http.delete<{ sucesso: boolean }>(`${this.endpoint}/reservas/${reservaId}`);
  }

  meusCupoes(): Observable<
    {
      _id: string;
      codigo: string;
      percentagemDesconto: number;
      supermercadoId: string | null;
      supermercado: string | null;
      tipoDesconto?: 'percentagem' | 'valor';
      valorDesconto?: number;
      prazo?: string;
      ativo: boolean;
      expirado: boolean;
    }[]
  > {
    return this.http
      .get<{
        sucesso: boolean;
        cupoes: {
          _id: string;
          codigo: string;
          percentagemDesconto: number;
          supermercadoId: string | null;
          supermercado: string | null;
          tipoDesconto?: 'percentagem' | 'valor';
          valorDesconto?: number;
          prazo?: string;
          ativo: boolean;
          expirado: boolean;
        }[];
      }>(`${API_URL}/users/cupoes`)
      .pipe(map((res) => res.cupoes));
  }

  validarCupao(
    codigo: string,
    supermercadoId: string,
  ): Observable<{
    sucesso: boolean;
    percentagemDesconto: number;
    tipoDesconto: 'percentagem' | 'valor';
    valorDesconto: number;
    cupaoId: string;
  }> {
    return this.http.post<{
      sucesso: boolean;
      percentagemDesconto: number;
      tipoDesconto: 'percentagem' | 'valor';
      valorDesconto: number;
      cupaoId: string;
    }>(
      `${this.endpoint}/validar-cupao`,
      {
        codigo,
        supermercadoId,
      },
    );
  }

  listarEncomendas(): Observable<Order[]> {
    return this.http
      .get<OrdersResponseDTO>(this.endpoint)
      .pipe(map((res) => res.encomendas.map((dto) => new Order(this.formatOrder(dto)))));
  }

  obterEncomenda(id: string): Observable<Order> {
    return this.http
      .get<OrderResponseDTO>(`${this.endpoint}/${id}`)
      .pipe(map((res) => new Order(this.formatOrder(res.encomenda))));
  }

 

  private formatOrder(order: OrderDTO): OrderDTO {
    if (order.produtos) {
      order.produtos.forEach((item) => {
        if (item.produtoId && typeof item.produtoId !== 'string') {
          item.produtoId.imagem = formatImageUrl(item.produtoId.imagem);
        }
      });
    }
    return order;
  }

  cancelarEncomenda(id: string): Observable<Order> {
    return this.http
      .post<OrderResponseDTO>(`${this.endpoint}/${id}/cancelar`, {})
      .pipe(map((res) => new Order(this.formatOrder(res.encomenda))));
  }

  confirmarRececao(id: string): Observable<Order> {
    return this.http
      .post<OrderResponseDTO>(`${this.endpoint}/${id}/confirmar-rececao`, {})
      .pipe(map((res) => new Order(this.formatOrder(res.encomenda))));
  }

  simularPagamento(id: string): Observable<Order> {
    return this.http
      .post<OrderResponseDTO>(`${this.endpoint}/${id}/simular-pagamento`, {})
      .pipe(map((res) => new Order(this.formatOrder(res.encomenda))));
  }

  getStripeConfig(): Observable<{ publishableKey: string }> {
    return this.http.get<{ publishableKey: string }>(`${this.endpoint}/stripe-config`);
  }

  simularPagamentoSucessoStripe(paymentIntentId: string): Observable<any> {
    return this.http.post(`${this.endpoint}/simular-pagamento-sucesso`, { paymentIntentId });
  }
}
