import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export interface Notification {
  message: string;
  type: 'success' | 'danger' | 'info' | 'warning';
  id: number;
}

@Injectable({
  providedIn: 'root'
})
export class NotificationService {
  private readonly notificationsSubject = new BehaviorSubject<Notification[]>([]);
  readonly notifications$ = this.notificationsSubject.asObservable();
  private counter = 0;

  private get currentNotifications(): Notification[] {
    return this.notificationsSubject.value;
  }

  show(message: string, type: Notification['type'] = 'info', duration: number = 5000) {
    const id = this.counter++;
    const newNotification: Notification = { message, type, id };
    
    this.notificationsSubject.next(this.currentNotifications.concat(newNotification));

    if (duration > 0) {
      setTimeout(() => this.remove(id), duration);
    }
  }

  showSuccess(message: string) {
    this.show(message, 'success');
  }

  showError(message: string) {
    this.show(message, 'danger');
  }

  showInfo(message: string) {
    this.show(message, 'info');
  }

  showWarning(message: string) {
    this.show(message, 'warning');
  }

  remove(id: number) {
    this.notificationsSubject.next(this.currentNotifications.filter(x => x.id !== id));
  }
}

