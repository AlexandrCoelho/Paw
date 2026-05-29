import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable } from 'rxjs';
import { SupermarketDTO } from '../models/supermarket.dto';
import { API_URL } from '../app.config';
import { CategoryDTO } from '../models/category.dto';
import { HomePromotionsDTO } from '../models/home-promotions.dto';
import { CouponDTO } from '../models/coupon.dto';

@Injectable({
  providedIn: 'root',
})
export class SupermarketService {
  private apiUrl = `${API_URL}/supermercados`;

  private readonly selectedSupermarketIdSubject = new BehaviorSubject<string | null>(null);
  readonly selectedSupermarketId$ = this.selectedSupermarketIdSubject.asObservable();

  constructor(private http: HttpClient) {}

  getSupermarkets(): Observable<SupermarketDTO[]> {
    return this.http.get<SupermarketDTO[]>(this.apiUrl);
  }

  getCategorias(): Observable<CategoryDTO[]> {
    return this.http.get<CategoryDTO[]>(`${this.apiUrl}/categorias`);
  }

  getPromocoes(): Observable<HomePromotionsDTO> {
    return this.http.get<HomePromotionsDTO>(`${this.apiUrl}/promocoes`);
  }

  getSupermarket(id: string): Observable<SupermarketDTO> {
    return this.http.get<SupermarketDTO>(`${this.apiUrl}/${id}`);
  }

  getMetodosCusto(id: string): Observable<string> {
    return this.http.get<string>(`${this.apiUrl}/${id}/metodoPreco`);
  }

  getCupoes(supermercadoId: string): Observable<{ nome: string; cupoes: CouponDTO[] }> {
    return this.http.get<{ nome: string; cupoes: CouponDTO[] }>(`${this.apiUrl}/${supermercadoId}/cupoes`);
  }

  selectSupermarket(id: string) {
    this.selectedSupermarketIdSubject.next(id);
  }
}

