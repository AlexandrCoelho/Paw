import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ProductDTO } from '../../models/product.dto';

@Component({
  selector: 'app-product-item',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './product-item.component.html',
  styleUrl: './product-item.component.css',
})
export class ProductItemComponent {
  @Input({ required: true }) product!: ProductDTO;
  @Output() verDetalhe = new EventEmitter<ProductDTO>();

  onVerDetalhe(): void {
    this.verDetalhe.emit(this.product);
  }
}
