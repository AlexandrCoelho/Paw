import { Injectable } from '@angular/core';
import { BehaviorSubject, combineLatest, map } from 'rxjs';
import { CartItem } from '../models/cart-item.dto';

export interface CupaoCarrinho {
  codigo: string;
  tipoDesconto: 'percentagem' | 'valor';
  percentagem: number;
  valor: number;
}

@Injectable({
  providedIn: 'root',
})
export class CartService {
  private readonly STORAGE_KEY = 'cart';

  /** BehaviorSubjects usados para gerir estado reativo do carrinho. */
  private readonly itemsSubject = new BehaviorSubject<CartItem[]>(this.loadFromStorage());
  private readonly cupaoSubject = new BehaviorSubject<CupaoCarrinho | null>(this.loadCupao());
  private readonly custoEntregaSubject = new BehaviorSubject<number>(0);

  readonly items$ = this.itemsSubject.asObservable();
  readonly cupao$ = this.cupaoSubject.asObservable();
  readonly custoEntrega$ = this.custoEntregaSubject.asObservable();

  readonly totalItems$ = this.items$.pipe(map((items) => this.calcularTotalItems(items)));
  readonly activeSupermarketId$ = this.items$.pipe(map((items) => this.getActiveSupermarketId(items)));
  readonly activeSupermarketNome$ = this.items$.pipe(map((items) => this.getActiveSupermarketNome(items)));
  readonly subtotalPrice$ = this.items$.pipe(map((items) => this.calcularSubtotal(items)));
  readonly discountValue$ = combineLatest([this.items$, this.cupao$]).pipe(
    map(([items, cupao]) => this.calcularDesconto(this.calcularSubtotal(items), cupao)),
  );
  readonly totalIVA$ = this.items$.pipe(map((items) => this.calcularIVA(items)));
  readonly totalPrice$ = combineLatest([this.items$, this.cupao$, this.custoEntrega$]).pipe(
    map(([items, cupao, custoEntrega]) => {
      const subtotal = this.calcularSubtotal(items);
      return subtotal - this.calcularDesconto(subtotal, cupao) + custoEntrega;
    }),
  );

  /** Número total de itens no carrinho */
  totalItems(): number {
    return this.calcularTotalItems(this.items());
  }

  /** Supermercado atual do carrinho */
  activeSupermarketId(): string | null {
    return this.getActiveSupermarketId(this.items());
  }

  activeSupermarketNome(): string | null {
    return this.getActiveSupermarketNome(this.items());
  }

  /** Subtotal puro (sem cupão) */
  subtotalPrice(): number {
    return this.calcularSubtotal(this.items());
  }

  /** Valor deduzido pelo cupão */
  discountValue(): number {
    return this.calcularDesconto(this.subtotalPrice(), this.cupao());
  }

  /** Valor total do IVA incluído */
  totalIVA(): number {
    return this.calcularIVA(this.items());
  }

  /** Valor total final */
  totalPrice(): number {
    return this.subtotalPrice() - this.discountValue() + this.custoEntrega();
  }

  items(): CartItem[] {
    return this.itemsSubject.value;
  }

  cupao(): CupaoCarrinho | null {
    return this.cupaoSubject.value;
  }

  custoEntrega(): number {
    return this.custoEntregaSubject.value;
  }

  setCustoEntrega(custo: number): void {
    this.custoEntregaSubject.next(custo);
  }

  addItem(item: CartItem): { sucesso: boolean; erro?: string } {
    if (item.stockDisponivel <= 0) {
      return { sucesso: false, erro: 'Este produto não tem stock disponível.' };
    }

    const currentItems = this.items();

    // Regra: Apenas um supermercado no carrinho
    if (currentItems.length > 0 && currentItems[0].supermercadoId !== item.supermercadoId) {
      return {
        sucesso: false,
        erro: `Só pode adicionar produtos de um supermercado de cada vez. Finalize ou limpe o carrinho atual.`,
      };
    }

    const existingIndex = currentItems.findIndex((i) => i.produtoId === item.produtoId);

    if (existingIndex >= 0) {
      const existing = currentItems[existingIndex];
      const novaQuantidade = existing.quantidade + item.quantidade;

      if (novaQuantidade > item.stockDisponivel) {
        return {
          sucesso: false,
          erro: `Stock insuficiente. Disponível: ${item.stockDisponivel}.`,
        };
      }

      const updated = currentItems.slice();
      updated[existingIndex] = Object.assign({}, existing, { quantidade: novaQuantidade });
      this.itemsSubject.next(updated);
    } else {
      this.itemsSubject.next(currentItems.concat([Object.assign({}, item)]));
    }

    this.saveToStorage();
    return { sucesso: true };
  }

  updateQuantity(produtoId: string, quantidade: number): void {
    const currentItems = this.items();
    const index = currentItems.findIndex((i) => i.produtoId === produtoId);
    if (index < 0) {
      return;
    }

    const item = currentItems[index];

    if (quantidade <= 0) {
      this.removeItem(produtoId);
      return;
    }

    if (quantidade > item.stockDisponivel) return;

    const updated = currentItems.slice();
    updated[index] = Object.assign({}, item, { quantidade: quantidade });
    this.itemsSubject.next(updated);
    this.saveToStorage();
  }

  removeItem(produtoId: string): void {
    const updated = this.items().filter((i) => i.produtoId !== produtoId);
    this.itemsSubject.next(updated);
    if (updated.length === 0) {
      this.cupaoSubject.next(null);
      this.custoEntregaSubject.next(0);
    }
    this.saveToStorage();
  }

  clearCart(): void {
    this.itemsSubject.next([]);
    this.cupaoSubject.next(null);
    this.custoEntregaSubject.next(0);
    localStorage.removeItem(this.STORAGE_KEY);
    localStorage.removeItem(this.STORAGE_KEY + '_cupao');
  }

  applyCoupon(cupao: CupaoCarrinho) {
    this.cupaoSubject.next(cupao);
    this.saveToStorage();
  }

  removeCoupon() {
    this.cupaoSubject.next(null);
    this.saveToStorage();
  }

  private calcularTotalItems(items: CartItem[]): number {
    return items.reduce((sum, item) => sum + item.quantidade, 0);
  }

  private getActiveSupermarketId(items: CartItem[]): string | null {
    return items.length > 0 ? items[0].supermercadoId : null;
  }

  private getActiveSupermarketNome(items: CartItem[]): string | null {
    return items.length > 0 ? items[0].supermercadoNome : null;
  }

  private calcularSubtotal(items: CartItem[]): number {
    return items.reduce((s, item) => s + item.preco * item.quantidade, 0);
  }

  private calcularDesconto(subtotal: number, cupaoAtual: CupaoCarrinho | null): number {
    if (!cupaoAtual) return 0;

    if (cupaoAtual.tipoDesconto === 'valor') {
      return Math.min(subtotal, cupaoAtual.valor);
    }

    return subtotal * (cupaoAtual.percentagem / 100);
  }

  private calcularIVA(items: CartItem[]): number {
    return items.reduce((sum, item) => {
      // O preço já inclui IVA. Para extrair: Preço - (Preço / (1 + taxa/100))
      const taxa = item.iva || 23;
      const valorIVAUnitario = item.preco - item.preco / (1 + taxa / 100);
      return sum + valorIVAUnitario * item.quantidade;
    }, 0);
  }

  private saveToStorage(): void {
    localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.items()));
    const cupaoAtual = this.cupao();
    if (cupaoAtual) {
      localStorage.setItem(this.STORAGE_KEY + '_cupao', JSON.stringify(cupaoAtual));
    } else {
      localStorage.removeItem(this.STORAGE_KEY + '_cupao');
    }
  }

  private loadFromStorage(): CartItem[] {
    try {
      const data = localStorage.getItem(this.STORAGE_KEY);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  private loadCupao(): CupaoCarrinho | null {
    try {
      const data = localStorage.getItem(this.STORAGE_KEY + '_cupao');
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }
}
