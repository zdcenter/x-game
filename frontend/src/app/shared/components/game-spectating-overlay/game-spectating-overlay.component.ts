import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { I18nService } from '../../../core/i18n/i18n.service';
import { GameStatus } from '../../../core/models/game.model';

export interface SpectatingPlayerInfo {
  id: string;
  score?: number | string;
  status?: string;
}

@Component({
  selector: 'app-game-spectating-overlay',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './game-spectating-overlay.component.html'
})
export class GameSpectatingOverlayComponent {
  @Input() players: SpectatingPlayerInfo[] = [];
  @Input() currentUserId: string = '';
  
  i18n = inject(I18nService);
  GameStatus = GameStatus;
}
