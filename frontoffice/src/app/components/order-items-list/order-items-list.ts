import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { OrderListItem } from '../../models/orderlist-item.dto';

@Component({
  selector: 'app-order-items-list',
  imports: [CommonModule],
  templateUrl: './order-items-list.html',
  styleUrl: './order-items-list.css',
})
export class OrderItemsList {
  @Input() items: OrderListItem[] = [];
  @Input() editable = false;
  @Input() compact = false;
  @Input() maxHeight = '';

  @Output() quantityChange = new EventEmitter<{ id: string; quantidade: number }>();
  @Output() remove = new EventEmitter<string>();

  updateQuantity(item: OrderListItem, quantidade: number): void {
    if (!this.editable) return;
    this.quantityChange.emit({ id: item.id, quantidade });
  }
}
