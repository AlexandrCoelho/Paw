import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges } from '@angular/core';

@Component({
  selector: 'app-pagination',
  imports: [CommonModule],
  templateUrl: './pagination.html',
  styleUrl: './pagination.css',
})
export class Pagination {
  @Input({ required: true }) currentPage = 1;
  @Input() totalPages?: number;
  @Input() pageNumbers?: number[];
  @Input() items: unknown[] = [];
  @Input() pageSize = 10;
  @Input() ariaLabel = 'Paginação';

  @Output() pageChange = new EventEmitter<number>();
  @Output() pagedItemsChange = new EventEmitter<unknown[]>();

  get resolvedTotalPages(): number {
    return this.totalPages || Math.max(1, Math.ceil(this.items.length / this.pageSize));
  }

  get resolvedPageNumbers(): number[] {
    return this.pageNumbers || Array.from({ length: this.resolvedTotalPages }, (_, index) => index + 1);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['items'] || changes['pageSize'] || changes['currentPage']) {
      const start = (this.currentPage - 1) * this.pageSize;
      this.pagedItemsChange.emit(this.items.slice(start, start + this.pageSize));
    }
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.resolvedTotalPages || page === this.currentPage) {
      return;
    }

    this.pageChange.emit(page);
  }
}
