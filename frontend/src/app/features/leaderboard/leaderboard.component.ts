import { Component, OnInit, AfterViewInit, ViewChild, ElementRef, HostListener, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { LeaderboardService, LeaderboardEntry, LeaderboardResponse } from '../../core/services/leaderboard.service';
import { GameStatsService, GameDifficultyRecord } from '../../core/services/game-stats.service';
import { GameRegistryService } from "../../core/services/game-registry.service";
import { FriendService } from '../../core/services/friend.service';
import { ToastService } from '../../core/services/toast.service';
import { AudioService } from '../../core/services/audio.service';
import { HapticService } from '../../core/services/haptic.service';
import { AuthStore } from '../../core/auth/auth.store';
import { GAME_DEFINITIONS } from '../../core/config/game-definitions';
import { LevelBadgeComponent } from '../../shared/components/level-badge/level-badge.component';

export interface LeaderboardGameCategory {
  id: string;
  nameKey: string;
  defaultName: string;
  icon: string;
  gameIds: string[];
}

export const LEADERBOARD_CATEGORIES: LeaderboardGameCategory[] = [
  {
    id: 'all',
    nameKey: 'leaderboard.category.all',
    defaultName: '全部',
    icon: '🌟',
    gameIds: []
  },
  {
    id: 'logic',
    nameKey: 'leaderboard.category.logic',
    defaultName: '逻辑解谜',
    icon: '🧠',
    gameIds: ['nonogram', 'minesweeper', 'sudoku', 'lightsout', 'hashi', 'tents']
  },
  {
    id: 'arcade',
    nameKey: 'leaderboard.category.arcade',
    defaultName: '消除街机',
    icon: '⚡',
    gameIds: ['tetris', 'hexa', 'drop2048', 'block', 'tilematch']
  },
  {
    id: 'strategy',
    nameKey: 'leaderboard.category.strategy',
    defaultName: '棋盘策略',
    icon: '♟️',
    gameIds: ['gomoku', 'sliding', 'watersort', 'sokoban', 'classic2048', 'connect']
  },
  {
    id: 'brain',
    nameKey: 'leaderboard.category.brain',
    defaultName: '数字文字',
    icon: '🔢',
    gameIds: ['codebreaker', 'math24', 'idiom']
  }
];

@Component({
  selector: 'app-leaderboard',
  standalone: true,
  imports: [CommonModule, LevelBadgeComponent],
  template: `
    <div class="min-h-[calc(100vh-64px)] w-full bg-[var(--color-bg-main)] py-4 md:py-8">
      <div class="w-full max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 flex flex-col gap-6">

        <!-- Top Header -->
        <div class="flex items-center gap-3 border-b border-[var(--color-border-card)] pb-5">
          <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-[var(--color-accent-from)] to-[var(--color-accent-to)] flex items-center justify-center text-2xl shadow-lg shrink-0">
            🏆
          </div>
          <div class="min-w-0">
            <h1 class="text-2xl md:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-[var(--color-accent-from)] to-[var(--color-accent-to)] truncate">
              {{ i18n.t('leaderboard.title')() || '天梯排行榜' }}
            </h1>
            <p class="text-xs sm:text-sm text-[var(--color-text-muted)] truncate">
              {{ selectedGameId() === 'global' ? (i18n.t('leaderboard.global_desc')() || '全网脑力天梯总榜，见证全能脑力王者诞生') : (selectedGame()?.titleKey ? (i18n.t(selectedGame()!.titleKey)() + ' · 全服实力榜与难度极限纪录') : '游戏排行榜') }}
            </p>
          </div>
        </div>

        <!-- Capsule Navigation Bar (20 Games + Global) -->
        <div class="bg-[var(--color-bg-card)] border border-[var(--color-border-card)] rounded-2xl p-3 sm:p-4 shadow-xs flex flex-col gap-3">
          
          <!-- Top Control Header: Label, Category Tabs, Search & View Mode -->
          <div class="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--color-border-card)]/60 pb-2.5">
            
            <!-- Left: Filter Title & Count Pill -->
            <div class="flex items-center gap-2 shrink-0">
              <span class="text-base sm:text-lg">🎯</span>
              <span class="text-xs sm:text-sm font-black text-[var(--color-text-main)]">
                {{ i18n.t('leaderboard.select_game_filter')() || '选择游戏天梯' }}
              </span>
              <span class="text-[10px] px-2 py-0.5 rounded-full bg-[var(--color-bg-main)] text-[var(--color-accent-from)] font-mono font-bold border border-[var(--color-border-card)]">
                {{ i18n.currentLang() === 'zh' ? games.length + ' 款竞技榜' : games.length + ' Games' }}
              </span>
            </div>

            <!-- Center: Category Filter Pills -->
            <div class="flex items-center gap-1 overflow-x-auto scrollbar-none no-scrollbar py-0.5 max-w-full">
              @for (cat of categories; track cat.id) {
                <button (click)="selectCategory(cat.id)"
                        class="px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1 active:scale-95 border shrink-0"
                        [class.bg-[var(--color-accent-from)]]="selectedCategory() === cat.id"
                        [class.text-white]="selectedCategory() === cat.id"
                        [class.border-transparent]="selectedCategory() === cat.id"
                        [class.shadow-xs]="selectedCategory() === cat.id"
                        [class.bg-[var(--color-bg-main)]]="selectedCategory() !== cat.id"
                        [class.text-[var(--color-text-secondary)]]="selectedCategory() !== cat.id"
                        [class.border-[var(--color-border-card)]]="selectedCategory() !== cat.id"
                        [class.hover:border-[var(--color-accent-from)]/40]="selectedCategory() !== cat.id">
                  <span>{{ cat.icon }}</span>
                  <span>{{ i18n.t(cat.nameKey)() || cat.defaultName }}</span>
                  @if (cat.id !== 'all') {
                    <span class="text-[10px] opacity-75 font-mono">({{ cat.gameIds.length }})</span>
                  }
                </button>
              }
            </div>

            <!-- Right: Search & View Toggle -->
            <div class="flex items-center gap-1.5 ml-auto">
              <!-- Compact Search Input -->
              <div class="relative flex items-center">
                <span class="absolute left-2.5 text-xs text-[var(--color-text-muted)] pointer-events-none">🔍</span>
                <input type="text"
                       [placeholder]="i18n.t('leaderboard.search_placeholder')() || '搜索游戏...'"
                       [value]="searchQuery()"
                       (input)="onSearchInput($event)"
                       class="pl-7 pr-6 py-1 w-24 sm:w-32 text-xs bg-[var(--color-bg-main)] text-[var(--color-text-main)] placeholder-[var(--color-text-muted)] border border-[var(--color-border-card)] rounded-lg focus:outline-none focus:border-[var(--color-accent-from)] transition-all">
                @if (searchQuery()) {
                  <button (click)="clearSearch()"
                          class="absolute right-1.5 text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] cursor-pointer">
                    ✕
                  </button>
                }
              </div>

              <!-- View Mode Toggle (Grid Matrix vs Single Row Carousel) -->
              <button (click)="toggleViewMode()"
                      [title]="isExpanded() ? (i18n.t('leaderboard.view_carousel')() || '单行轮播') : (i18n.t('leaderboard.view_grid')() || '全景平铺 (20款)')"
                      class="px-2.5 py-1 rounded-lg text-xs font-bold transition-all border flex items-center gap-1 cursor-pointer active:scale-95 bg-[var(--color-bg-main)] text-[var(--color-text-main)] border-[var(--color-border-card)] hover:border-[var(--color-accent-from)] shadow-xs">
                <span>{{ isExpanded() ? '⊟' : '⊞' }}</span>
                <span class="hidden sm:inline">{{ isExpanded() ? (i18n.t('leaderboard.view_carousel')() || '单行轮播') : (i18n.t('leaderboard.view_grid')() || '全景平铺') }}</span>
              </button>
            </div>
          </div>

          <!-- Mode 1: Carousel Track with smooth Left/Right navigation (Default) -->
          @if (!isExpanded()) {
            <div class="relative flex items-center group/carousel">
              <!-- Left Arrow Button -->
              <button (click)="scrollCarousel(-260)"
                      [disabled]="!canScrollLeft()"
                      class="absolute -left-2 z-10 w-7 h-7 rounded-full bg-[var(--color-bg-card)] border border-[var(--color-border-card)] shadow-md text-xs font-black flex items-center justify-center text-[var(--color-text-main)] hover:bg-[var(--color-accent-from)] hover:text-white transition-all cursor-pointer active:scale-90 disabled:opacity-0 disabled:pointer-events-none"
                      [title]="i18n.t('leaderboard.scroll_left')() || '向左滚动'">
                ‹
              </button>

              <!-- Left Fade Mask -->
              @if (canScrollLeft()) {
                <div class="pointer-events-none absolute left-0 top-0 bottom-0 w-8 bg-gradient-to-r from-[var(--color-bg-card)] to-transparent z-[5]"></div>
              }

              <!-- Scrollable Track -->
              <div #carouselContainer
                   (scroll)="checkScroll()"
                   class="flex items-center gap-1.5 sm:gap-2 overflow-x-auto py-1 scroll-smooth w-full scrollbar-none no-scrollbar">
                
                <!-- Global Capsule (Shown when in 'all' or when not searching) -->
                @if (selectedCategory() === 'all' && !searchQuery()) {
                  <button (click)="selectGame('global')"
                          id="capsule-global"
                          class="px-3.5 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-black transition-all shrink-0 flex items-center gap-1.5 cursor-pointer border active:scale-95 shadow-xs"
                          [class.bg-[var(--color-accent-from)]]="selectedGameId() === 'global'"
                          [class.text-white]="selectedGameId() === 'global'"
                          [class.border-transparent]="selectedGameId() === 'global'"
                          [class.shadow-md]="selectedGameId() === 'global'"
                          [class.bg-[var(--color-bg-main)]]="selectedGameId() !== 'global'"
                          [class.text-[var(--color-text-secondary)]]="selectedGameId() !== 'global'"
                          [class.border-[var(--color-border-card)]]="selectedGameId() !== 'global'">
                    <span>🌍</span>
                    <span>{{ i18n.t('leaderboard.global')() || '全站总榜 (Global)' }}</span>
                  </button>
                }

                <!-- Individual Game Capsules -->
                @for (g of filteredGames(); track g.id) {
                  <button (click)="selectGame(g.id)"
                          [id]="'capsule-' + g.id"
                          class="px-3 py-1.5 sm:py-2 rounded-xl text-xs sm:text-sm font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer border active:scale-95 shadow-xs hover:border-[var(--color-accent-from)]/50"
                          [class.bg-[var(--color-accent-from)]]="selectedGameId() === g.id"
                          [class.text-white]="selectedGameId() === g.id"
                          [class.border-transparent]="selectedGameId() === g.id"
                          [class.shadow-md]="selectedGameId() === g.id"
                          [class.bg-[var(--color-bg-main)]]="selectedGameId() !== g.id"
                          [class.text-[var(--color-text-secondary)]]="selectedGameId() !== g.id"
                          [class.border-[var(--color-border-card)]]="selectedGameId() !== g.id">
                    <span>{{ g.iconEmoji }}</span>
                    <span>{{ i18n.t(g.titleKey)() || g.id }}</span>
                  </button>
                }

                @if (filteredGames().length === 0 && selectedCategory() !== 'all') {
                  <div class="text-xs text-[var(--color-text-muted)] py-1.5 px-3">
                    {{ i18n.t('leaderboard.no_games_found')() || '当前分类下暂无匹配游戏' }}
                  </div>
                }
              </div>

              <!-- Right Fade Mask -->
              @if (canScrollRight()) {
                <div class="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-[var(--color-bg-card)] to-transparent z-[5]"></div>
              }

              <!-- Right Arrow Button -->
              <button (click)="scrollCarousel(260)"
                      [disabled]="!canScrollRight()"
                      class="absolute -right-2 z-10 w-7 h-7 rounded-full bg-[var(--color-bg-card)] border border-[var(--color-border-card)] shadow-md text-xs font-black flex items-center justify-center text-[var(--color-text-main)] hover:bg-[var(--color-accent-from)] hover:text-white transition-all cursor-pointer active:scale-90 disabled:opacity-0 disabled:pointer-events-none"
                      [title]="i18n.t('leaderboard.scroll_right')() || '向右滚动'">
                ›
              </button>
            </div>
          } @else {
            <!-- Mode 2: Expanded Grid Matrix View (Displays ALL 20 games at once) -->
            <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7 gap-2 pt-1 transition-all">
              <!-- Global Card -->
              @if (selectedCategory() === 'all' && !searchQuery()) {
                <button (click)="selectGame('global')"
                        class="p-2 sm:p-2.5 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center gap-2 cursor-pointer border active:scale-95 shadow-xs"
                        [class.bg-[var(--color-accent-from)]]="selectedGameId() === 'global'"
                        [class.text-white]="selectedGameId() === 'global'"
                        [class.border-transparent]="selectedGameId() === 'global'"
                        [class.shadow-md]="selectedGameId() === 'global'"
                        [class.bg-[var(--color-bg-main)]]="selectedGameId() !== 'global'"
                        [class.text-[var(--color-text-secondary)]]="selectedGameId() !== 'global'"
                        [class.border-[var(--color-border-card)]]="selectedGameId() !== 'global'">
                  <span class="text-base sm:text-lg">🌍</span>
                  <span class="truncate">{{ i18n.t('leaderboard.global')() || '全站总榜' }}</span>
                </button>
              }

              @for (g of filteredGames(); track g.id) {
                <button (click)="selectGame(g.id)"
                        class="p-2 sm:p-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer border active:scale-95 shadow-xs hover:border-[var(--color-accent-from)]/40 text-left min-w-0"
                        [class.bg-[var(--color-accent-from)]]="selectedGameId() === g.id"
                        [class.text-white]="selectedGameId() === g.id"
                        [class.border-transparent]="selectedGameId() === g.id"
                        [class.shadow-md]="selectedGameId() === g.id"
                        [class.bg-[var(--color-bg-main)]]="selectedGameId() !== g.id"
                        [class.text-[var(--color-text-secondary)]]="selectedGameId() !== g.id"
                        [class.border-[var(--color-border-card)]]="selectedGameId() !== g.id">
                  <span class="text-base sm:text-lg shrink-0">{{ g.iconEmoji }}</span>
                  <span class="truncate">{{ i18n.t(g.titleKey)() || g.id }}</span>
                </button>
              }
            </div>
          }

        </div>

        <!-- Section 1: Pinnacle Milestones Hall (Only when a specific game is selected) -->
        @if (selectedGameId() !== 'global') {
          <div class="bg-[var(--color-bg-card)] rounded-2xl border border-[var(--color-border-card)] p-4 sm:p-5 shadow-xs flex flex-col gap-3.5">
            <div class="flex items-center justify-between border-b border-[var(--color-border-card)] pb-3">
              <div class="flex items-center gap-2">
                <span class="text-xl sm:text-2xl drop-shadow-sm">👑</span>
                <div>
                  <h2 class="text-sm sm:text-base font-black tracking-tight text-[var(--color-text-main)] flex items-center gap-1.5">
                    <span>{{ selectedGameTitle() }} · {{ i18n.t('lobby.hall_of_fame_title')() || '各难度极限纪录殿堂' }}</span>
                    <span class="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-500 border border-amber-500/20">All-Time</span>
                  </h2>
                  <p class="text-[11px] text-[var(--color-text-secondary)]">
                    各难度殿堂榜首纪录保持者，点击任意难度可快速过滤下方详细天梯
                  </p>
                </div>
              </div>

              <!-- Quick Play CTA -->
              <button (click)="challengeRecord(selectedDifficulty() === 'all' ? '' : selectedDifficulty())"
                      class="px-3 py-1.5 rounded-xl bg-gradient-to-r from-[var(--color-accent-from)] to-[var(--color-accent-to)] text-white text-xs font-bold flex items-center gap-1 shadow-sm hover:opacity-95 active:scale-95 cursor-pointer shrink-0">
                <span>🎮</span>
                <span>即刻开玩</span>
              </button>
            </div>

            @if (loadingPinnacle()) {
              <div class="py-8 flex flex-col items-center justify-center gap-2">
                <div class="w-6 h-6 border-2 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
                <span class="text-xs text-[var(--color-text-muted)]">加载极限纪录...</span>
              </div>
            } @else if (pinnacleRecords().length > 0) {
              <div class="flex flex-col gap-2">
                @for (rec of pinnacleRecords(); track rec.difficulty) {
                  <div class="group flex items-center justify-between gap-1.5 sm:gap-3 px-2 sm:px-4 py-2 sm:py-2.5 rounded-xl border transition-all cursor-pointer hover:shadow-xs"
                       [class.border-amber-500]="selectedDifficulty() === rec.difficulty"
                       [class.bg-amber-500/5]="selectedDifficulty() === rec.difficulty"
                       [class.border-[var(--color-border-card)]]="selectedDifficulty() !== rec.difficulty"
                       [class.bg-[var(--color-bg-main)]/60]="selectedDifficulty() !== rec.difficulty"
                       (click)="setDifficulty(rec.difficulty)">
                    
                    <!-- Difficulty & Spec (Left Column) -->
                    <div class="flex items-center gap-1.5 sm:gap-2.5 shrink-0 w-[58px] sm:w-[125px]">
                      <span class="w-2 sm:w-2.5 h-2 sm:h-2.5 rounded-full shrink-0" [ngClass]="getDifficultyDotClass(rec.difficulty)"></span>
                      <div class="flex flex-col min-w-0 leading-tight">
                        <span class="text-xs sm:text-sm font-black text-[var(--color-text-main)] tracking-wide truncate">
                          {{ getDifficultyName(selectedGameId(), rec.difficulty) }}
                        </span>
                        @if (getDifficultySpec(selectedGameId(), rec.difficulty)) {
                          <span class="text-[10px] text-[var(--color-text-muted)] font-mono truncate">
                            {{ getDifficultySpec(selectedGameId(), rec.difficulty) }}
                          </span>
                        }
                      </div>
                    </div>

                    <!-- Champion & Record (Center Column) -->
                    @if (rec.user_id > 0) {
                      <div class="flex items-center justify-between sm:justify-start gap-1 sm:gap-6 flex-1 min-w-0 px-1 sm:px-2">
                        <!-- User info -->
                        <div class="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink">
                          <span class="text-sm sm:text-base shrink-0">👑</span>
                          <span class="text-xs sm:text-sm font-bold text-[var(--color-text-main)] truncate max-w-[65px] sm:max-w-[120px]">
                            {{ rec.username }}
                          </span>
                          <app-level-badge [level]="rec.level || 1" size="xs" />
                        </div>

                        <!-- Record value -->
                        <div class="flex items-baseline gap-1.5 sm:gap-2 shrink-0">
                          @if (rec.rank_type === 'time') {
                            <div class="flex items-baseline gap-0.5 sm:gap-1">
                              <span class="text-xs text-emerald-500 font-bold">⚡</span>
                              <span class="text-xs sm:text-base font-black font-mono text-emerald-500 whitespace-nowrap">
                                {{ formatTime(rec.best_time) }}
                              </span>
                              <span class="text-[10px] text-[var(--color-text-muted)] hidden md:inline ml-0.5">{{ i18n.currentLang() === 'zh' ? '全网极速' : 'Fastest' }}</span>
                            </div>
                          } @else {
                            <div class="flex items-baseline gap-0.5 sm:gap-1">
                              <span class="text-xs text-amber-500 font-bold">🏆</span>
                              <span class="text-xs sm:text-base font-black font-mono text-amber-500 whitespace-nowrap">
                                {{ rec.best_score }}
                              </span>
                              <span class="text-[10px] text-[var(--color-text-muted)] hidden md:inline ml-0.5">{{ i18n.currentLang() === 'zh' ? '最高分' : 'High Score' }}</span>
                            </div>
                          }
                          <span class="text-[10px] text-[var(--color-text-muted)] font-mono hidden sm:inline">
                            {{ formatAchievedDate(rec.achieved_at) }}
                          </span>
                        </div>
                      </div>
                    } @else {
                      <!-- Unclaimed -->
                      <div class="flex items-center justify-between sm:justify-start gap-1 sm:gap-2 flex-1 min-w-0 px-1 sm:px-2">
                        <div class="flex items-center gap-1 sm:gap-1.5 text-xs text-[var(--color-text-muted)] min-w-0">
                          <span class="text-xs sm:text-sm opacity-50 shrink-0">🚩</span>
                          <span class="font-medium text-[11px] sm:text-xs truncate whitespace-nowrap">
                            <span class="sm:hidden">{{ i18n.currentLang() === 'zh' ? '虚位以待' : 'Unclaimed' }}</span>
                            <span class="hidden sm:inline">{{ i18n.currentLang() === 'zh' ? '虚位以待 · 首通载入殿堂' : 'Unclaimed · Set the first record' }}</span>
                          </span>
                        </div>
                        <span class="text-xs font-mono text-[var(--color-text-muted)] opacity-50 shrink-0 whitespace-nowrap">⚡ --:--</span>
                      </div>
                    }

                    <!-- CTA Action Button (Right Column) -->
                    <div class="shrink-0" (click)="$event.stopPropagation()">
                      @if (rec.user_id > 0) {
                        <button (click)="challengeRecord(rec.difficulty)"
                                class="px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500 text-amber-500 hover:text-white border border-amber-500/20 text-xs font-bold flex items-center gap-0.5 sm:gap-1 transition-all active:scale-95 cursor-pointer shadow-xs">
                          <span>⚔️</span>
                          @if (i18n.currentLang() === 'zh') {
                            <span class="hidden sm:inline">破纪录</span><span>挑战</span>
                          } @else {
                            <span>Beat Record</span>
                          }
                        </button>
                      } @else {
                        <button (click)="challengeRecord(rec.difficulty)"
                                class="px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-[var(--color-accent-from)]/10 hover:bg-[var(--color-accent-from)] text-[var(--color-accent-from)] hover:text-white border border-[var(--color-accent-from)]/30 text-xs font-bold flex items-center gap-0.5 sm:gap-1 transition-all active:scale-95 cursor-pointer shadow-xs">
                          <span>🚀</span>
                          <span>{{ i18n.currentLang() === 'zh' ? '抢首登' : 'Claim First' }}</span>
                        </button>
                      }
                    </div>

                  </div>
                }
              </div>
            }
          </div>
        }

        <!-- Section 2: Detailed Ranking Sub-filters (Difficulty & Period) -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <!-- Difficulty Capsule Filter (Game Mode) -->
          @if (selectedGameId() !== 'global' && gameDifficulties().length > 0) {
            <div class="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none no-scrollbar">
              <button (click)="setDifficulty('all')"
                      class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer border active:scale-95 shadow-xs"
                      [class.bg-[var(--color-accent-from)]]="selectedDifficulty() === 'all'"
                      [class.text-white]="selectedDifficulty() === 'all'"
                      [class.border-transparent]="selectedDifficulty() === 'all'"
                      [class.bg-[var(--color-bg-card)]]="selectedDifficulty() !== 'all'"
                      [class.text-[var(--color-text-secondary)]]="selectedDifficulty() !== 'all'"
                      [class.border-[var(--color-border-card)]]="selectedDifficulty() !== 'all'">
                {{ i18n.t('game.all_difficulties')() || '全部难度' }}
              </button>

              @for (d of gameDifficulties(); track d.id) {
                <button (click)="setDifficulty(d.id)"
                        class="px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer border active:scale-95 shadow-xs"
                        [class.bg-[var(--color-accent-from)]]="selectedDifficulty() === d.id"
                        [class.text-white]="selectedDifficulty() === d.id"
                        [class.border-transparent]="selectedDifficulty() === d.id"
                        [class.bg-[var(--color-bg-card)]]="selectedDifficulty() !== d.id"
                        [class.text-[var(--color-text-secondary)]]="selectedDifficulty() !== d.id"
                        [class.border-[var(--color-border-card)]]="selectedDifficulty() !== d.id">
                  <span class="w-2 h-2 rounded-full" [ngClass]="getDifficultyDotClass(d.id)"></span>
                  <span>{{ getDifficultyName(selectedGameId(), d.id) }}</span>
                  @if (d.desc) {
                    <span class="text-[10px] opacity-75 font-mono">({{ d.desc }})</span>
                  }
                </button>
              }
            </div>
          } @else {
            <div></div>
          }

          <!-- Period toggle -->
          <div class="flex rounded-xl border border-[var(--color-border-card)] overflow-hidden shadow-xs ml-auto">
            <button (click)="setPeriod('all')"
                    class="px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer"
                    [class]="selectedPeriod() === 'all'
                      ? 'bg-[var(--color-accent-from)] text-white'
                      : 'bg-[var(--color-bg-card)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]'">
              {{ i18n.t('leaderboard.all_time')() || '历史总榜' }}
            </button>
            <button (click)="setPeriod('weekly')"
                    class="px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer"
                    [class]="selectedPeriod() === 'weekly'
                      ? 'bg-[var(--color-accent-from)] text-white'
                      : 'bg-[var(--color-bg-card)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]'">
              {{ i18n.t('leaderboard.weekly')() || '本周热门' }}
            </button>
          </div>
        </div>

        <!-- My Rank Highlight & Jump -->
        @if (authStore.isAuthenticated() && data()) {
          @if (data()?.my_rank && data()!.my_rank > 0) {
            <div class="flex items-center justify-between px-4 py-3 rounded-2xl border border-[var(--color-accent-from)]/30 bg-[var(--color-accent-from)]/10 shadow-xs">
              <div class="flex items-center gap-3">
                <span class="text-2xl font-black text-[var(--color-accent-from)] font-mono">#{{ data()!.my_rank }}</span>
                <div>
                  <p class="text-xs sm:text-sm font-bold text-[var(--color-text-main)]">{{ i18n.t('leaderboard.my_rank')() || '我的排名' }}</p>
                  <p class="text-xs text-[var(--color-text-muted)]">{{ authStore.currentUser()?.username }}</p>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <button (click)="scrollToMyRank()"
                        class="px-3 py-1.5 rounded-xl bg-[var(--color-accent-from)] hover:brightness-110 text-white font-bold text-xs flex items-center gap-1.5 active:scale-95 transition-all shadow-xs cursor-pointer">
                  <span>🎯</span>
                  <span>定位我的席位</span>
                </button>
              </div>
            </div>
          } @else if (selectedGameId() !== 'global') {
            <div class="flex items-center justify-between px-4 py-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/10 shadow-xs">
              <div class="flex items-center gap-2">
                <span class="text-base">🚀</span>
                <span class="text-xs sm:text-sm font-bold text-[var(--color-text-main)]">当前难度暂未上榜 · 开启挑战即可冲入天梯！</span>
              </div>
              <button (click)="challengeRecord(selectedDifficulty() === 'all' ? '' : selectedDifficulty())"
                      class="px-3 py-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-white font-bold text-xs flex items-center gap-1 active:scale-95 transition-all shadow-xs cursor-pointer">
                <span>即刻冲榜 →</span>
              </button>
            </div>
          }
        }

        <!-- Section 3: Ranking Table -->
        <div class="bg-[var(--color-bg-card)] rounded-2xl border border-[var(--color-border-card)] overflow-hidden shadow-xs">
          @if (isLoading()) {
            <div class="flex items-center justify-center h-48">
              <div class="animate-spin rounded-full h-8 w-8 border-b-2 border-[var(--color-accent-to)]"></div>
            </div>
          } @else if (!data()?.entries?.length) {
            <div class="flex flex-col items-center justify-center py-14 px-4 text-center gap-3">
              <div class="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-2xl shadow-xs">
                🚩
              </div>
              <div class="max-w-md">
                <h3 class="text-sm sm:text-base font-black text-[var(--color-text-main)] mb-1">
                  {{ selectedGameTitle() }} · {{ selectedDifficulty() === 'all' ? (i18n.currentLang() === 'zh' ? '天梯虚位以待' : 'Leaderboard Open') : (getDifficultyName(selectedGameId(), selectedDifficulty()) + (i18n.currentLang() === 'zh' ? ' 暂无登顶记录' : ' — No records yet')) }}
                </h3>
                <p class="text-xs text-[var(--color-text-secondary)] leading-relaxed">
                  {{ i18n.currentLang() === 'zh'
                    ? '目前全网尚未有玩家在此难度打入天梯。现在开启挑战，你将成为全网首位载入殿堂史册的纪录开创者！'
                    : 'No players have claimed a spot on this difficulty leaderboard yet. Start a match now to set the very first record!' }}
                </p>
              </div>
              @if (selectedGameId() !== 'global') {
                <button (click)="challengeRecord(selectedDifficulty() === 'all' ? '' : selectedDifficulty())"
                        class="mt-1 px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600 text-white text-xs sm:text-sm font-black shadow-sm hover:shadow-md active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer">
                  <span>🚀</span>
                  <span>{{ i18n.currentLang() === 'zh' ? '即刻发起首登挑战' : 'Claim First Record' }}</span>
                  <span>→</span>
                </button>
              }
            </div>
          } @else {
            <!-- Header row -->
            <div class="grid grid-cols-12 gap-2 px-4 py-3 text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)] border-b border-[var(--color-border-card)]">
              <div class="col-span-1 text-center">#</div>
              <div class="col-span-5 sm:col-span-4">{{ i18n.t('leaderboard.player')() || '玩家' }}</div>
              @if (selectedGameId() === 'global') {
                <div class="col-span-2 text-right">{{ i18n.t('leaderboard.level')() || '等级' }}</div>
                <div class="col-span-2 sm:col-span-3 text-right flex items-center justify-end gap-1">
                  <span>🪙</span>
                  <span class="hidden sm:inline">{{ i18n.t('leaderboard.coins')() || '脑力币' }}</span>
                </div>
                <div class="col-span-2 sm:col-span-2 text-right">{{ i18n.t('leaderboard.xp')() || '经验' }}</div>
              } @else {
                <div class="col-span-3 sm:col-span-3 text-right">
                  {{ isTimeType() ? (i18n.t('leaderboard.best_time')() || '最佳用时') : (i18n.t('leaderboard.best_score')() || '最高得分') }}
                </div>
                <div class="col-span-3 sm:col-span-2 text-right">
                  {{ i18n.t('leaderboard.plays')() || '通关/场次' }}
                </div>
                <div class="hidden sm:flex col-span-2 text-right items-center justify-end gap-1">
                  <span>🪙</span>
                  <span class="hidden sm:inline">{{ i18n.t('leaderboard.coins')() || '脑力币' }}</span>
                </div>
              }
            </div>

            <!-- Table Rows -->
            @for (entry of data()!.entries; track entry.user_id) {
              <div [id]="'entry-row-' + entry.user_id"
                   class="grid grid-cols-12 gap-2 px-4 py-3 border-b border-[var(--color-border-card)]/50 last:border-0 transition-all hover:bg-[var(--color-bg-main)]/50 items-center rounded-xl"
                   [class.bg-[var(--color-accent-from)]/10]="entry.is_current_user"
                   [class.ring-1]="entry.is_current_user"
                   [class.ring-[var(--color-accent-from)]/40]="entry.is_current_user">
                <!-- Rank -->
                <div class="col-span-1 text-center font-mono font-black"
                     [ngClass]="rankColor(entry.rank)">
                  @if (entry.rank <= 3) {
                    <span class="text-base">{{ rankMedal(entry.rank) }}</span>
                  } @else {
                    <span>{{ entry.rank }}</span>
                  }
                </div>
                <!-- Player -->
                <div class="col-span-5 sm:col-span-4 flex items-center gap-2 min-w-0">
                  <span class="font-bold text-xs sm:text-sm truncate" [class.text-[var(--color-accent-from)]]="entry.is_current_user">
                    {{ entry.username }}
                    @if (entry.is_current_user) {
                      <span class="text-xs ml-1 opacity-60">({{ i18n.t('leaderboard.you')() || '你' }})</span>
                    }
                  </span>
                  @if (entry.level) {
                    <app-level-badge [level]="entry.level" size="xs" />
                  }
                  @if (!entry.is_current_user && authStore.isAuthenticated()) {
                    <button (click)="addFriend(entry.user_id)" class="opacity-0 group-hover:opacity-100 p-1 text-blue-500 hover:bg-blue-500/10 rounded-full transition-all cursor-pointer" [title]="i18n.t('game.add_friend')() || '加好友'">
                      <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"></path></svg>
                    </button>
                  }
                </div>
                <!-- Global Mode Columns -->
                @if (selectedGameId() === 'global') {
                  <div class="col-span-2 text-right font-mono font-bold text-[var(--color-accent-from)] text-xs sm:text-sm">
                    Lv.{{ entry.level }}
                  </div>
                  <div class="col-span-2 sm:col-span-3 text-right font-mono font-bold text-amber-500 flex items-center justify-end gap-1 text-xs sm:text-sm">
                    <span class="text-xs">🪙</span>
                    <span>{{ (entry.brain_coins || 0) | number }}</span>
                  </div>
                  <div class="col-span-2 sm:col-span-2 text-right text-xs sm:text-sm text-[var(--color-text-muted)] font-mono">
                    {{ entry.xp | number }} XP
                  </div>
                } @else {
                  <!-- Game-Specific Columns -->
                  <div class="col-span-3 sm:col-span-3 text-right font-mono font-bold text-[var(--color-accent-to)] text-xs sm:text-sm">
                    @if (isTimeType()) {
                      ⚡ {{ formatTime(entry.best_time) }}
                    } @else {
                      🏆 {{ (entry.best_score || entry.rating || 0) | number }}
                    }
                  </div>
                  <div class="col-span-3 sm:col-span-2 text-right text-xs sm:text-sm text-[var(--color-text-muted)]">
                    @if (entry.win_count > 0 && entry.play_count > 0) {
                      <span>{{ entry.play_count }} <span class="text-[10px] opacity-75">({{ getWinRate(entry) }}%)</span></span>
                    } @else {
                      <span>{{ entry.play_count }}</span>
                    }
                  </div>
                  <div class="hidden sm:flex col-span-2 text-right font-mono font-bold text-amber-500 items-center justify-end gap-1 text-xs sm:text-sm">
                    <span class="text-xs">🪙</span>
                    <span>{{ (entry.brain_coins || 0) | number }}</span>
                  </div>
                }
              </div>
            }
          }
        </div>

        <!-- Pagination Controls -->
        @if (data() && (data()!.total || 0) > 0) {
          <div class="flex flex-col sm:flex-row items-center justify-between gap-4 px-5 py-3.5 bg-[var(--color-bg-card)] rounded-2xl border border-[var(--color-border-card)] shadow-xs">
            <div class="text-xs sm:text-sm font-semibold text-[var(--color-text-muted)] flex items-center gap-2">
              <span class="inline-block w-2 h-2 rounded-full bg-[var(--color-accent-from)]"></span>
              <span>{{ totalPlayersLabel() }}</span>
            </div>

            <div class="flex items-center gap-3">
              <button
                (click)="prevPage()"
                [disabled]="currentPage() <= 1 || isLoading()"
                class="px-3.5 py-1.5 rounded-lg text-xs font-bold border border-[var(--color-border-card)] bg-[var(--color-bg-main)] text-[var(--color-text-main)] transition-all hover:bg-[var(--color-accent-from)]/10 disabled:opacity-40 disabled:cursor-not-allowed">
                ← {{ i18n.t('leaderboard.prev')() || '上一页' }}
              </button>

              <span class="text-xs font-mono font-bold text-[var(--color-text-main)] px-2">
                {{ pageInfoLabel() }}
              </span>

              <button
                (click)="nextPage()"
                [disabled]="currentPage() >= (data()?.total_pages || 1) || isLoading()"
                class="px-3.5 py-1.5 rounded-lg text-xs font-bold border border-[var(--color-border-card)] bg-[var(--color-bg-main)] text-[var(--color-text-main)] transition-all hover:bg-[var(--color-accent-from)]/10 disabled:opacity-40 disabled:cursor-not-allowed">
                {{ i18n.t('leaderboard.next')() || '下一页' }} →
              </button>
            </div>
          </div>
        }

      </div>
    </div>
  `
})
export class LeaderboardComponent implements OnInit, AfterViewInit {
  i18n = inject(I18nService);
  private friendService = inject(FriendService);
  authStore = inject(AuthStore);
  private leaderboardService = inject(LeaderboardService);
  private statsService = inject(GameStatsService);
  private gameRegistry = inject(GameRegistryService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  audio = inject(AudioService);
  haptic = inject(HapticService);

  games = GAME_DEFINITIONS;
  categories = LEADERBOARD_CATEGORIES;

  selectedGameId = signal<string>('global');
  selectedCategory = signal<string>('all');
  searchQuery = signal<string>('');
  selectedDifficulty = signal<string>('all');
  selectedPeriod = signal<string>('all');
  readonly currentTime = signal<number>(Date.now());
  readonly isExpanded = signal<boolean>(false);
  currentPage = signal<number>(1);

  canScrollLeft = signal<boolean>(false);
  canScrollRight = signal<boolean>(true);

  @ViewChild('carouselContainer') carouselContainer?: ElementRef<HTMLDivElement>;

  isLoading = signal(false);
  data = signal<LeaderboardResponse | null>(null);

  pinnacleRecords = signal<GameDifficultyRecord[]>([]);
  loadingPinnacle = signal<boolean>(false);

  filteredGames = computed(() => {
    const cat = this.selectedCategory();
    const q = this.searchQuery().trim().toLowerCase();

    return this.games.filter(g => {
      if (cat !== 'all') {
        const catDef = LEADERBOARD_CATEGORIES.find(c => c.id === cat);
        if (catDef && !catDef.gameIds.includes(g.id)) {
          return false;
        }
      }
      if (q) {
        const title = (this.i18n.t(g.titleKey)() || g.id).toLowerCase();
        if (!title.includes(q) && !g.id.toLowerCase().includes(q)) {
          return false;
        }
      }
      return true;
    });
  });

  selectedGame = computed(() => GAME_DEFINITIONS.find(g => g.id === this.selectedGameId()));

  selectedGameTitle = computed(() => {
    const g = this.selectedGame();
    if (!g) return '';
    return this.i18n.t(g.titleKey)() || g.id;
  });

  gameDifficulties = computed(() => {
    const gameId = this.selectedGameId();
    if (gameId === 'global') return [];
    const config = this.gameRegistry.getConfig(gameId);
    return config?.difficulties || [];
  });

  totalPlayersLabel = computed(() => {
    const total = this.data()?.total || 0;
    const raw = this.i18n.t('leaderboard.total_players', { total })() || `共 ${total} 位玩家`;
    return raw.replace(/\[total\]/g, String(total)).replace(/\{total\}/g, String(total));
  });

  pageInfoLabel = computed(() => {
    const page = this.currentPage();
    const total = this.data()?.total_pages || 1;
    const raw = this.i18n.t('leaderboard.page', { page, total })() || `${page} / ${total}`;
    return raw
      .replace(/\[page\]/g, String(page))
      .replace(/\{page\}/g, String(page))
      .replace(/\[total\]/g, String(total))
      .replace(/\{total\}/g, String(total));
  });

  isTimeType = computed(() => {
    const timeGames = [
      'nonogram', 'minesweeper', 'sudoku', 'sliding', 'codebreaker',
      'math24', 'watersort', 'sokoban', 'lightsout', 'connect',
      'hashi', 'idiom', 'tents'
    ];
    return timeGames.includes(this.selectedGameId());
  });

  ngOnInit(): void {
    // Check if game or difficulty is requested via query params
    const initialGame = this.route.snapshot.queryParams['game'];
    const initialDiff = this.route.snapshot.queryParams['difficulty'];
    if (initialGame && (initialGame === 'global' || this.games.some(g => g.id === initialGame))) {
      this.selectedGameId.set(initialGame);
      if (initialDiff) {
        this.selectedDifficulty.set(initialDiff);
      }
    }
    this.reloadAll();
  }

  ngAfterViewInit(): void {
    if (typeof window !== 'undefined') {
      setTimeout(() => this.checkScroll(), 250);
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    this.checkScroll();
  }

  selectCategory(catId: string): void {
    if (this.selectedCategory() === catId) return;
    this.haptic.vibrateLight();
    this.audio.playClick();
    this.selectedCategory.set(catId);
    setTimeout(() => this.checkScroll(), 100);
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.searchQuery.set(input.value || '');
    setTimeout(() => this.checkScroll(), 100);
  }

  clearSearch(): void {
    this.searchQuery.set('');
    setTimeout(() => this.checkScroll(), 100);
  }

  toggleViewMode(): void {
    this.haptic.vibrateLight();
    this.audio.playClick();
    this.isExpanded.update(v => !v);
    if (!this.isExpanded()) {
      setTimeout(() => this.checkScroll(), 150);
    }
  }

  scrollCarousel(offset: number): void {
    this.haptic.vibrateLight();
    this.audio.playClick();
    const el = this.carouselContainer?.nativeElement;
    if (el) {
      el.scrollBy({ left: offset, behavior: 'smooth' });
      setTimeout(() => this.checkScroll(), 300);
    }
  }

  checkScroll(): void {
    const el = this.carouselContainer?.nativeElement;
    if (!el) return;
    this.canScrollLeft.set(el.scrollLeft > 10);
    this.canScrollRight.set(el.scrollLeft < el.scrollWidth - el.clientWidth - 10);
  }

  selectGame(gameId: string): void {
    if (this.selectedGameId() === gameId) return;
    this.haptic.vibrateLight();
    this.audio.playClick();
    this.selectedGameId.set(gameId);
    this.selectedDifficulty.set('all');
    this.currentPage.set(1);
    this.reloadAll();
    if (typeof document !== 'undefined') {
      setTimeout(() => {
        const el = document.getElementById('capsule-' + gameId);
        el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
        this.checkScroll();
      }, 50);
    }
  }

  setDifficulty(diffId: string): void {
    if (this.selectedDifficulty() === diffId) return;
    this.selectedDifficulty.set(diffId);
    this.currentPage.set(1);
    this.loadTable();
  }

  setPeriod(p: string): void {
    if (this.selectedPeriod() !== p) {
      this.selectedPeriod.set(p);
      this.currentPage.set(1);
      this.loadTable();
    }
  }

  private reloadAll(): void {
    const gameId = this.selectedGameId();
    if (gameId !== 'global') {
      this.fetchPinnacleRecords(gameId);
    } else {
      this.pinnacleRecords.set([]);
    }
    this.loadTable();
  }

  private fetchPinnacleRecords(gameId: string): void {
    this.loadingPinnacle.set(true);
    this.statsService.getGameDifficultyRecords(gameId).subscribe({
      next: res => {
        this.pinnacleRecords.set(res.records || []);
        this.loadingPinnacle.set(false);
      },
      error: () => {
        this.pinnacleRecords.set([]);
        this.loadingPinnacle.set(false);
      }
    });
  }

  private loadTable(): void {
    this.isLoading.set(true);
    const options: any = {
      period: this.selectedPeriod(),
      page: this.currentPage(),
      limit: 20,
    };
    if (this.selectedDifficulty() !== 'all') {
      options.difficulty = this.selectedDifficulty();
    }

    this.leaderboardService.getLeaderboard(this.selectedGameId(), options).subscribe({
      next: r => { this.data.set(r); this.isLoading.set(false); },
      error: () => { this.isLoading.set(false); }
    });
  }

  challengeRecord(difficulty?: string): void {
    const lang = this.i18n.currentLang();
    const gameId = this.selectedGameId();
    if (gameId === 'global') return;
    const qp: any = {};
    if (difficulty && difficulty !== 'all') {
      qp.difficulty = difficulty;
    }
    this.router.navigate([`/${lang}/games/${gameId}`], { queryParams: qp });
  }

  getDifficultyName(gameId: string, diffId: string): string {
    const config = this.gameRegistry.getConfig(gameId);
    if (config?.difficulties) {
      const match = config.difficulties.find(d => d.id === diffId);
      if (match) {
        return match.labelKey ? (this.i18n.t(match.labelKey)() || match.id) : match.id;
      }
    }
    const dict: Record<string, string> = {
      easy: '简单',
      medium: '中等',
      hard: '困难',
      expert: '专家',
      master: '大师',
      '3x3': '3×3 阶',
      '4x4': '4×4 阶',
      '5x5': '5×5 阶'
    };
    return dict[diffId] || diffId;
  }

  getDifficultySpec(gameId: string, diffId: string): string {
    const config = this.gameRegistry.getConfig(gameId);
    if (config?.difficulties) {
      const match = config.difficulties.find(d => d.id === diffId);
      if (match) {
        return match.descKey ? (this.i18n.t(match.descKey)() || match.desc || '') : (match.desc || '');
      }
    }
    return '';
  }

  getDifficultyDotClass(diff: string): string {
    switch (diff?.toLowerCase()) {
      case 'easy':
      case '3x3':
        return 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]';
      case 'medium':
      case '4x4':
        return 'bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]';
      case 'hard':
      case '5x5':
        return 'bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]';
      case 'expert':
        return 'bg-purple-500 shadow-[0_0_8px_rgba(168,85,247,0.5)]';
      case 'master':
        return 'bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.5)]';
      default:
        return 'bg-zinc-400';
    }
  }

  prevPage(): void {
    if (this.currentPage() > 1) {
      this.currentPage.update(p => p - 1);
      this.loadTable();
    }
  }

  nextPage(): void {
    const totalPages = this.data()?.total_pages ?? 1;
    if (this.currentPage() < totalPages) {
      this.currentPage.update(p => p + 1);
      this.loadTable();
    }
  }

  rankColor(rank: number): string {
    if (rank === 1) return 'text-amber-400';
    if (rank === 2) return 'text-slate-400';
    if (rank === 3) return 'text-amber-600';
    return 'text-[var(--color-text-muted)]';
  }

  rankMedal(rank: number): string {
    return ['🥇','🥈','🥉'][rank - 1] ?? String(rank);
  }

  formatTime(s: number): string {
    if (!s || s <= 0) return '--:--';
    const m = Math.floor(s / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return `${m}:${sec}`;
  }

  formatAchievedDate(dateStr: string): string {
    if (!dateStr || dateStr.startsWith('0001')) return '';
    try {
      const date = new Date(dateStr);
      const diffHours = (this.currentTime() - date.getTime()) / (1000 * 60 * 60);
      if (diffHours < 1) return '刚刚';
      if (diffHours < 24) return `${Math.floor(diffHours)}小时前`;
      if (diffHours < 48) return '昨天';
      return `${date.getMonth() + 1}/${date.getDate()}`;
    } catch {
      return '';
    }
  }

  getWinRate(entry: LeaderboardEntry): string {
    if (entry.play_count === 0) return '0.0';
    return ((entry.win_count / entry.play_count) * 100).toFixed(1);
  }

  private toast = inject(ToastService);

  addFriend(userId: number) {
    this.friendService.sendRequest(userId).subscribe(() => {
      this.toast.success(this.i18n.t('game.friend_request_sent')() || '好友请求已发送');
    });
  }

  scrollToMyRank(): void {
    const myRank = this.data()?.my_rank;
    if (!myRank || myRank <= 0) return;

    const limit = this.data()?.limit || 20;
    const targetPage = Math.ceil(myRank / limit);

    if (this.currentPage() !== targetPage) {
      this.currentPage.set(targetPage);
      this.loadTable();
      setTimeout(() => this.highlightMyRow(), 350);
    } else {
      this.highlightMyRow();
    }
  }

  private highlightMyRow(): void {
    const currentUserId = this.authStore.currentUser()?.id;
    if (!currentUserId || typeof document === 'undefined') return;
    const el = document.getElementById('entry-row-' + currentUserId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-amber-400', 'bg-amber-500/20');
      setTimeout(() => {
        el.classList.remove('ring-2', 'ring-amber-400', 'bg-amber-500/20');
      }, 2500);
    }
  }
}
