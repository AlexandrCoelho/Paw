import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UserStatsService, UserStats } from '../../services/user-stats.service';
import { AuthService } from '../../services/auth.service';
import { SocketService } from '../../services/socket.service';
import { RouterModule } from '@angular/router';
import { CouponDTO } from '../../models/coupon.dto';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit {
  constructor(
    private statsService: UserStatsService,
    private authService: AuthService,
    private socketService: SocketService
  ) {}
  
  stats: UserStats | null = null;
  cupoes: CouponDTO[] = [];
  loading = true;

  get currentUser() {
    return this.authService.currentUser;
  }

  ngOnInit(): void {

    this.statsService.getStats().subscribe({
      next: (res) => {
        this.stats = res.stats;
        this.loading = false;
      },
      error: () => {
        this.loading = false;
      }
    });

    this.carregarCupoes();

    this.socketService.onEvent('status-encomenda').subscribe((data: any) => {
      if (data?.cupaoId) {
        this.carregarCupoes();
      }
    });
  }

  private carregarCupoes(): void {
    this.statsService.getCupoes().subscribe({
      next: (res) => this.cupoes = res.cupoes || [],
      error: () => this.cupoes = []
    });
  }

  getCupaoLabel(cupao: CouponDTO): string {
    return cupao.tipoDesconto === 'valor'
      ? `${(cupao.valorDesconto || 0).toFixed(2)}€`
      : `${cupao.percentagemDesconto}%`;
  }
}
