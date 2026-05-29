import { Component, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ProductService } from '../../services/product.service';
import { ProductDTO } from '../../models/product.dto';
import { PrecoComparacao } from '../preco-comparacao/preco-comparacao';
import { CartService } from '../../services/cart.service';
import { NotificationService } from '../../services/notification.service';

@Component({
  selector: 'app-product-detail',
  standalone: true,
  imports: [CommonModule, RouterModule, PrecoComparacao],
  templateUrl: './product-detail.component.html',
  styleUrl: './product-detail.component.css',
  host: { 'class': 'd-block w-100' }
})
export class ProductDetailComponent implements OnInit {
  private _produtoBase?: ProductDTO;

  @Input() set produtoBase(val: ProductDTO | undefined) {
    this._produtoBase = val;
    if (val) this.loading = false;
  }
  get produtoBase(): ProductDTO | undefined {
    return this._produtoBase;
  }

  loading = true;
  error: string | null = null;

  constructor(
    private route: ActivatedRoute,
    private rest: ProductService,
    private cartService: CartService,
    private notification: NotificationService
  ) {}

  ngOnInit(): void {
    if (!this.produtoBase) {
      this.route.params.subscribe((params) => {
        const id = params['id'];
        if (id) this.carregar(id);
      });
    }
  }

  adicionarAoCarrinho(): void {
    if (!this.produtoBase) return;
    
    const sId = (typeof this.produtoBase.supermercadoId === 'object') 
      ? this.produtoBase.supermercadoId._id 
      : String(this.produtoBase.supermercadoId);
    
    const sNome = (typeof this.produtoBase.supermercadoId === 'object') 
      ? this.produtoBase.supermercadoId.nome 
      : 'Supermercado';

    const res = this.cartService.addItem({
      produtoId: this.produtoBase._id,
      nome: this.produtoBase.nome,
      imagem: this.produtoBase.imagem,
      preco: this.produtoBase.preco,
      quantidade: 1,
      stockDisponivel: this.produtoBase.stockDisponivel,
      supermercadoId: sId,
      supermercadoNome: sNome,
      iva: this.produtoBase.iva
    });

    if (res.sucesso) {
      this.notification.showSuccess(`"${this.produtoBase.nome}" adicionado ao carrinho!`);
    } else {
      this.notification.showError(res.erro || 'Erro ao adicionar.');
    }
  }

  private carregar(id: string): void {
    this.loading = true;
    this.error = null;

    this.rest.getProduct(id).subscribe({
      next: (produto: ProductDTO) => {
        this.produtoBase = produto;
        this.loading = false;
      },
      error: () => {
        this.error = 'Produto não encontrado.';
        this.loading = false;
      },
    });
  }
}
