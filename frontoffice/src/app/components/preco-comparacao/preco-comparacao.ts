import { CommonModule } from '@angular/common';
import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { ProductDTO, ProductComparacaoDTO } from '../../models/product.dto';
import { ProductService } from '../../services/product.service';
import { CartService } from '../../services/cart.service';
import { NotificationService } from '../../services/notification.service';

interface OfertaMercado {
  produtoId: string;
  supermercadoId: string;
  supermercadoNome: string;
  supermercadoLocalizacao: string;
  preco: number;
  stockDisponivel: number;
  imagem: string;
  nome: string;
  iva: number;
  isMaisBarato: boolean;
  poupancaFaceMaisCaro: number;
}

@Component({
  selector: 'app-preco-comparacao',
  imports: [CommonModule],
  templateUrl: './preco-comparacao.html',
  styleUrl: './preco-comparacao.css',
})
export class PrecoComparacao implements OnChanges {
  @Input() produtoBase: ProductDTO | null = null;

  ofertas: OfertaMercado[] = [];
  loading = false;

  constructor(
    private productService: ProductService,
    private cartService: CartService,
    private notificationService: NotificationService,
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['produtoBase'] && this.produtoBase) {
      this.carregarComparacao(this.produtoBase);
    }
  }

  private carregarComparacao(produto: ProductDTO): void {
    this.loading = true;

    this.productService.compararPorNome(produto.nome).subscribe({
      next: (resultados) => {
        this.ofertas = this.construirOfertas(produto, resultados);
        this.loading = false;
      },
      error: () => {
        this.ofertas = this.construirOfertas(produto, []);
        this.loading = false;
      },
    });
  }

  private construirOfertas(produto: ProductDTO, comparacao: ProductComparacaoDTO[]): OfertaMercado[] {
    const toOferta = (p: ProductDTO | ProductComparacaoDTO): OfertaMercado => {
      // Garantir que temos um objeto de supermercado, mesmo que venha apenas o ID do backend
      const s = (typeof p.supermercadoId === 'object' && p.supermercadoId !== null) 
        ? p.supermercadoId 
        : { _id: String(p.supermercadoId), nome: 'Supermercado', localizacao: 'N/A' };

      return {
        produtoId: p._id,
        supermercadoId: s._id,
        supermercadoNome: s.nome,
        supermercadoLocalizacao: s.localizacao || 'Localização não disponível',
        preco: p.preco,
        stockDisponivel: p.stockDisponivel,
        imagem: p.imagem,
        nome: p.nome,
        iva: p.iva,
        isMaisBarato: false,
        poupancaFaceMaisCaro: 0,
      };
    };

    const vistos = new Set<string>();
    const lista = [produto, ...comparacao]
      .filter((p) => {
        const sId = (typeof p.supermercadoId === 'object' && p.supermercadoId !== null) 
          ? p.supermercadoId._id 
          : String(p.supermercadoId);
        return vistos.has(sId) ? false : !!vistos.add(sId);
      })
      .map(toOferta)
      .sort((a, b) => a.preco - b.preco);

    if (lista.length > 0) {
      const precoMaisCaro = lista[lista.length - 1].preco;
      lista[0].isMaisBarato = true;
      lista.forEach((o) => (o.poupancaFaceMaisCaro = precoMaisCaro - o.preco));
    }

    return lista;
  }

  adicionarAoCarrinho(oferta: OfertaMercado): void {
    const resultado = this.cartService.addItem({
      produtoId: oferta.produtoId,
      nome: oferta.nome,
      imagem: oferta.imagem,
      preco: oferta.preco,
      quantidade: 1,
      stockDisponivel: oferta.stockDisponivel,
      supermercadoId: oferta.supermercadoId,
      supermercadoNome: oferta.supermercadoNome,
      iva: oferta.iva,
    });

    if (resultado.sucesso) {
      this.notificationService.showSuccess(`"${oferta.nome}" adicionado ao carrinho!`);
    } else {
      this.notificationService.showError(resultado.erro || 'Erro ao adicionar.');
    }
  }
}
