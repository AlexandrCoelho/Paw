import { AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CartService } from '../../services/cart.service';
import { OrderService } from '../../services/order.service';
import { SupermarketService } from '../../services/supermarket.service';
import { AuthService } from '../../services/auth.service';
import { NotificationService } from '../../services/notification.service';
import { SupermarketDTO } from '../../models/supermarket.dto';
import { SupermarketMapComponent } from '../supermarket-map/supermarket-map.component';
import { OrderListItem } from '../../models/orderlist-item.dto';
import { OrderItemsList } from '../order-items-list/order-items-list';

interface CupaoDisponivel {
  codigo: string;
  tipoDesconto: 'percentagem' | 'valor';
  percentagemDesconto?: number;
  valorDesconto?: number;
}

@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, SupermarketMapComponent, OrderItemsList],
  templateUrl: './cart.component.html',
  styleUrl: './cart.component.css',
})
export class CartComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('cardElementContainer') cardElementContainer?: ElementRef<HTMLDivElement>;

  constructor(
    public cartService: CartService,
    private orderService: OrderService,
    private supermarketService: SupermarketService,
    private authService: AuthService,
    private router: Router,
    private notificationService: NotificationService,
  ) {}

  metodoEntrega: any = null;
  metodoPagamento: 'multibanco' | 'cartao' | 'defaultpagamento' = 'cartao';
  moradaEntrega = '';
  processando = false;
  supermercadoId!: string;
  supermercado?: SupermarketDTO;
  supermarketCenter?: [number, number];
  metodosCusto: { tipo: string; custo: number }[] = [];
  cupoesCliente: CupaoDisponivel[] = [];
  cupoesSupermercado: CupaoDisponivel[] = [];
  cardError = '';
  cardReady = false;
  private stripe: any;
  private stripeElements: any;
  private stripeCardElement: any;
  private stripeSetupPromise?: Promise<void>;

  // Dados do Mapa
  coordenadas?: { lat: number; lng: number };
  escolherNoMapa = false;

  get isEntregaDomicilio(): boolean {
    const tipo = this.metodoEntrega?.tipo;
    if (!tipo) return false;
    return tipo.includes('entrega') || tipo.includes('domicilio');
  }

  get isLoggedIn(): boolean {
    return this.authService.isLoggedIn();
  }

  get cartListItems(): OrderListItem[] {
    return this.cartService.items().map((item) => ({
      id: item.produtoId,
      nome: item.nome,
      imagem: item.imagem,
      precoUnitario: item.preco,
      quantidade: item.quantidade,
      stockDisponivel: item.stockDisponivel,
    }));
  }

  ngOnInit(): void {
    this.supermercadoId = this.cartService.activeSupermarketId() || '';

    if (this.supermercadoId) {
      this.supermarketService.getSupermarket(this.supermercadoId).subscribe((s) => {
        this.supermercado = s;
        if (s?.localizacaoGeo?.coordinates) {
          this.supermarketCenter = [s.localizacaoGeo.coordinates[1], s.localizacaoGeo.coordinates[0]];
        }
      });
      this.supermarketService.getMetodosCusto(this.supermercadoId).subscribe((res: any) => {
        if (res && !Array.isArray(res)) {
          this.metodosCusto = Object.entries(res).map(([tipo, custo]) => ({
            tipo: tipo,
            custo: (custo as number) || 0,
          }));
        } else {
          this.metodosCusto = res || [];
        }

        if (this.metodosCusto.length > 0 && !this.metodoEntrega) {
          this.metodoEntrega = this.metodosCusto[0];
        } else if (this.metodoEntrega) {
          const atualizado = this.metodosCusto.find((m) => m.tipo === this.metodoEntrega.tipo);
          if (atualizado) this.metodoEntrega = atualizado;
        }

        this.atualizarCustoEntrega();
      });
    }

    if (this.isLoggedIn) {
      this.carregarCupoes();
    }
  }

  ngAfterViewInit(): void {
    if (this.metodoPagamento === 'cartao') {
      setTimeout(() => this.prepararStripeCartao(), 0);
    }
  }

  ngOnDestroy(): void {
    this.destruirStripeCartao();
  }

  atualizarCustoEntrega(): void {
    if (this.metodoEntrega) {
      this.cartService.setCustoEntrega(this.metodoEntrega.custo);
    }
  }

  onMetodoPagamentoChange(): void {
    if (this.metodoPagamento === 'cartao') {
      setTimeout(() => this.prepararStripeCartao(), 0);
      return;
    }

    this.destruirStripeCartao();
  }

  getLabelCusto(tipo: string): string {
    const m = this.metodosCusto.find((metodo) => metodo.tipo === tipo);
    if (!m) return 'Grátis';
    return m.custo > 0 ? `${m.custo.toFixed(2)}€` : 'Grátis';
  }

  getMetodoLabel(tipo: string): string {
    const labels: { [key: string]: string } = {
      levantamento_loja: 'Levantamento em Loja',
      entrega_domicilio: 'Entrega ao Domicílio',
    };
    return labels[tipo] || tipo.replace(/_/g, ' ');
  }

  getMetodoEntregaLabel(tipo: string): string {
    return this.getMetodoLabel(tipo);
  }

  carregarCupoes(): void {
    this.orderService.meusCupoes().subscribe((cupoes) => {
      this.cupoesCliente = cupoes
        .filter((c) => c.ativo !== false && !c.expirado && (!c.supermercadoId || c.supermercadoId === this.supermercadoId))
        .map((c) => ({
          codigo: c.codigo,
          tipoDesconto: c.tipoDesconto || 'percentagem',
          percentagemDesconto: c.percentagemDesconto,
          valorDesconto: c.valorDesconto || 0,
        }));

      if (this.supermercadoId) {
        this.supermarketService.getCupoes(this.supermercadoId).subscribe((res) => {
        
          this.cupoesSupermercado = (res.cupoes || [])
            .filter((c) => c.ativo !== false && !c.expirado && !this.cupoesCliente.some((cc) => cc.codigo === c.codigo))
            .map((c) => ({
              codigo: c.codigo,
              tipoDesconto: c.tipoDesconto || 'percentagem',
              percentagemDesconto: c.percentagemDesconto,
              valorDesconto: c.valorDesconto || 0,
            }));
        });
      }
    });
  }

  selecionarCupao(cupao: CupaoDisponivel): void {
    if (this.cartService.cupao()?.codigo === cupao.codigo) {
      this.cartService.removeCoupon();
      return;
    }

    this.orderService.validarCupao(cupao.codigo, this.supermercadoId).subscribe({
      next: (res) => {
        if (res.sucesso) {
          this.cartService.applyCoupon({
            codigo: cupao.codigo,
            tipoDesconto: res.tipoDesconto || 'percentagem',
            percentagem: res.percentagemDesconto || 0,
            valor: res.valorDesconto || 0,
          });
        }
      },
      error: (err) => this.notificationService.showError(err.error?.erro || 'Cupão inválido.'),
    });
  }

  limparCarrinho(): void {
    this.cartService.clearCart();
    this.cupoesCliente = [];
    this.cupoesSupermercado = [];
  }

  atualizarQuantidadeItem(event: { id: string; quantidade: number }): void {
    this.cartService.updateQuantity(event.id, event.quantidade);
  }

  removerItem(produtoId: string): void {
    this.cartService.removeItem(produtoId);
  }

  getCupaoLabel(cupao: CupaoDisponivel): string {
    return cupao.tipoDesconto === 'valor'
      ? `-${(cupao.valorDesconto || 0).toFixed(2)}€`
      : `-${cupao.percentagemDesconto || 0}%`;
  }

  toggleMapa(): void {
    this.escolherNoMapa = !this.escolherNoMapa;
  }

  onLocalizacaoSelecionada(coords: { lat: number; lng: number; morada?: string }): void {
    this.coordenadas = coords;
    if (coords.morada) {
      this.moradaEntrega = coords.morada;
    }
  }

  onErroSelecao(mensagem: string): void {
    this.notificationService.showError(mensagem);
  }

  finalizarEncomenda(): void {
    if (!this.isLoggedIn) {
      this.notificationService.showInfo('Inicie sessão para comprar.');
      this.router.navigate(['/login']);
      return;
    }

    const items = this.cartService.items();
    if (items.length === 0) {
      return;
    }

    if (this.isEntregaDomicilio) {
      if (!this.moradaEntrega.trim()) {
        this.notificationService.showError('A morada é obrigatória.');
        return;
      }
      if (!this.coordenadas) {
        this.notificationService.showError('Selecione a localização exata no mapa.');
        this.escolherNoMapa = true;
        return;
      }
    }

    if (this.metodoPagamento === 'cartao' && (!this.stripeCardElement || !this.cardReady)) {
      this.notificationService.showError(this.cardError || 'Preencha corretamente os dados do cartão antes de pagar.');
      return;
    }

    this.processando = true;

    const payload = {
      supermercadoId: this.supermercadoId!,
      produtos: items.map((i) => ({ produtoId: i.produtoId, quantidade: i.quantidade })),
      metodoEntrega: this.metodoEntrega?.tipo,
      metodoPagamento: this.metodoPagamento,
      codigoCupao: this.cartService.cupao()?.codigo,
      coordenadas: this.coordenadas, // Campo que o backend pode estar a validar
      moradaEntrega: this.isEntregaDomicilio ? this.moradaEntrega : undefined,
      coordenadasEntrega:
        this.isEntregaDomicilio && this.coordenadas
          ? { lat: this.coordenadas.lat, lng: this.coordenadas.lng }
          : undefined,
    };

    this.orderService.criarReservaStock({
      supermercadoId: this.supermercadoId!,
      produtos: payload.produtos,
    }).subscribe({
      next: (reserva) => {
        this.criarEncomendaComReserva({ ...payload, reservaId: reserva._id });
      },
      error: (err) => {
        const mensagemErro = err.error?.error || err.error?.erro || 'Não foi possível reservar o stock. Por favor, tente novamente.';
        this.notificationService.showError(mensagemErro);
        this.processando = false;
      },
    });
  }

  private criarEncomendaComReserva(payload: {
    supermercadoId: string;
    produtos: { produtoId: string; quantidade: number }[];
    metodoEntrega?: string;
    metodoPagamento: string;
    codigoCupao?: string;
    coordenadas?: { lat: number; lng: number };
    moradaEntrega?: string;
    coordenadasEntrega?: { lat: number; lng: number };
    reservaId: string;
  }): void {
    this.orderService.criarEncomenda(payload).subscribe({
      next: (res) => {
        if (this.metodoPagamento === 'multibanco' && res.stripe) {
          this.processarPagamentoMultibanco(res.stripe.clientSecret, res.encomenda.id);
          return;
        }

        if (this.metodoPagamento === 'cartao' && res.stripe) {
          this.processarPagamentoCartao(res.stripe.clientSecret, res.encomenda.id);
          return;
        }

        this.cartService.clearCart();
        this.router.navigate(['/orders']);
      },
      error: (err) => {
        this.orderService.cancelarReservaStock(payload.reservaId).subscribe();
        console.error('Erro no Servidor:', err);
        const mensagemErro = err.error?.error || err.error?.erro || 'Ocorreu um erro ao processar a encomenda. Por favor, tente novamente.';
        this.notificationService.showError(mensagemErro);
        this.processando = false;
      },
    });
  }

  /**
   * Carrega o Stripe.js e gera a referência Multibanco.
   * A encomenda só é confirmada quando o webhook do Stripe indicar pagamento real.
   */
  private processarPagamentoMultibanco(clientSecret: string, encomendaId?: string): void {
    this.orderService.getStripeConfig().subscribe({
      next: async (config) => {
        try {
          // Carregar Stripe.js dinamicamente
          const stripeJs = await this.carregarStripeJs();
          const stripe = stripeJs(config.publishableKey);

          // Confirmar o pagamento Multibanco
          const { error, paymentIntent } = await stripe.confirmMultibancoPayment(clientSecret, {
            payment_method: {
              billing_details: {
                email: 'cliente@exemplo.com' // O Stripe Multibanco exige um email
              }
            },
            return_url: window.location.origin + '/orders'
          });

          if (error) {
            this.cancelarEncomendaPagamentoFalhado(encomendaId);
            this.notificationService.showError(error.message || 'Erro ao processar pagamento Multibanco.');
            this.processando = false;
            return;
          }

          if (paymentIntent?.next_action?.multibanco_display_details) {
            // SIMULAÇÃO: Mal geramos a referência, chamamos o nosso endpoint de simulação para confirmar a encomenda.
            // Em produção, isto NUNCA existiria, esperaríamos pelo Webhook do Stripe.
            this.orderService.simularPagamentoSucessoStripe(paymentIntent.id).subscribe({
              next: () => {
                this.cartService.clearCart();
                this.notificationService.showSuccess('Simulação: Referência paga com sucesso!');
                this.router.navigate(['/orders']);
                this.processando = false;
              },
              error: () => {
                this.notificationService.showInfo('Referência Multibanco gerada. Aguardando pagamento (Simulação falhou).');
                this.cartService.clearCart();
                this.router.navigate(['/orders']);
                this.processando = false;
              }
            });
          } else {
            // Pagamento processado diretamente
            this.cartService.clearCart();
            this.notificationService.showInfo('Pagamento registado. Estamos a atualizar a sua encomenda.');
            this.router.navigate(['/orders']);
          }
        } catch (err) {
          console.error('Erro Stripe:', err);
          this.cancelarEncomendaPagamentoFalhado(encomendaId);
          this.notificationService.showError('Erro ao carregar o sistema de pagamento.');
          this.processando = false;
        }
      },
      error: () => {
        this.cancelarEncomendaPagamentoFalhado(encomendaId);
        this.notificationService.showError('Erro ao obter configuração de pagamento.');
        this.processando = false;
      }
    });
  }

  /**
   * Processa o pagamento por Cartão (Simulação de teste).
   */
  private processarPagamentoCartao(clientSecret: string, encomendaId: string): void {
    this.orderService.getStripeConfig().subscribe({
      next: async (config) => {
        try {
          await this.prepararStripeCartao(config.publishableKey);

          if (!this.stripe || !this.stripeCardElement) {
            this.cancelarEncomendaPagamentoFalhado(encomendaId);
            this.notificationService.showError('Preencha os dados do cartão antes de pagar.');
            this.processando = false;
            return;
          }

          const { error, paymentIntent } = await this.stripe.confirmCardPayment(clientSecret, {
            payment_method: {
              card: this.stripeCardElement,
              billing_details: {
                email: this.authService.currentUser?.email || 'cliente@exemplo.com',
                name: this.authService.currentUser?.nome || 'Cliente PAW',
              },
            },
          });

          if (error) {
            this.cancelarEncomendaPagamentoFalhado(encomendaId);
            this.notificationService.showError(error.message || 'Erro ao processar pagamento por Cartão.');
            this.processando = false;
            return;
          }

          if (paymentIntent?.status === 'succeeded') {
            this.orderService.simularPagamentoSucessoStripe(paymentIntent.id).subscribe({
              next: () => {
                this.cartService.clearCart();
                this.notificationService.showSuccess('Pagamento efetuado com sucesso!');
                this.router.navigate(['/orders']);
                this.processando = false;
              },
              error: () => {
                this.cartService.clearCart();
                this.notificationService.showInfo('Pagamento aceite pelo Stripe. Estamos a atualizar a sua encomenda.');
                this.router.navigate(['/orders']);
                this.processando = false;
              },
            });
          } else {
            this.notificationService.showInfo('O pagamento está a ser processado.');
            this.router.navigate(['/orders']);
          }
        } catch (err) {
          console.error('Erro Stripe:', err);
          this.cancelarEncomendaPagamentoFalhado(encomendaId);
          this.notificationService.showError('Erro ao carregar o sistema de pagamento.');
          this.processando = false;
        }
      },
      error: () => {
        this.cancelarEncomendaPagamentoFalhado(encomendaId);
        this.notificationService.showError('Erro ao obter configuração de pagamento.');
        this.processando = false;
      }
    });
  }

  private async prepararStripeCartao(publishableKey?: string): Promise<void> {
    if (!publishableKey && this.stripeSetupPromise) {
      return this.stripeSetupPromise;
    }

    this.stripeSetupPromise = this.inicializarStripeCartao(publishableKey);
    return this.stripeSetupPromise;
  }

  private async inicializarStripeCartao(publishableKey?: string): Promise<void> {
    if (!this.cardElementContainer || this.stripeCardElement) return;

    if (!publishableKey) {
      const config = await firstValueFrom(this.orderService.getStripeConfig());
      publishableKey = config.publishableKey;
    }

    if (!publishableKey) {
      throw new Error('Chave pública Stripe não configurada.');
    }

    const stripeJs = await this.carregarStripeJs();
    this.stripe = stripeJs(publishableKey);
    this.stripeElements = this.stripe.elements();
    this.stripeCardElement = this.stripeElements.create('card', {
      hidePostalCode: true,
      style: {
        base: {
          color: '#212529',
          fontSize: '16px',
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          '::placeholder': { color: '#6c757d' },
        },
        invalid: { color: '#dc3545' },
      },
    });
    this.stripeCardElement.mount(this.cardElementContainer.nativeElement);
    this.stripeCardElement.on('change', (event: any) => {
      this.cardError = event.error?.message || '';
      this.cardReady = event.complete;
    });
  }

  private destruirStripeCartao(): void {
    if (this.stripeCardElement) {
      this.stripeCardElement.destroy();
    }

    this.stripeCardElement = null;
    this.stripeElements = null;
    this.cardReady = false;
    this.cardError = '';
    this.stripeSetupPromise = undefined;
  }

  private cancelarEncomendaPagamentoFalhado(encomendaId?: string): void {
    if (!encomendaId) return;
    this.orderService.cancelarEncomenda(encomendaId).subscribe({
      error: (err) => console.error('Erro ao anular encomenda após falha de pagamento:', err),
    });
  }

  /**
   * Carrega o script do Stripe.js dinamicamente se ainda não estiver carregado.
   */
  private carregarStripeJs(): Promise<any> {
    return new Promise((resolve, reject) => {
      if ((window as any).Stripe) {
        resolve((window as any).Stripe);
        return;
      }

      const script = document.createElement('script');
      script.src = 'https://js.stripe.com/v3/';
      script.onload = () => resolve((window as any).Stripe);
      script.onerror = () => reject(new Error('Não foi possível carregar o Stripe.js'));
      document.head.appendChild(script);
    });
  }

  
}
