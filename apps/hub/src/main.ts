import './tokens.css';
import './styles.css';
import type { GameManifest } from '@games/core';
import { createIcon } from './icons';
import { HubPlayer } from './player';
import { collectTags, filterGames, loadGames } from './registry';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function bootstrap(): void {
  const app = document.getElementById('app');
  if (!app) {
    return;
  }

  const allGames = loadGames();
  const allTags = collectTags(allGames);
  let searchQuery = '';
  let activeTag: string | null = null;
  let selectedId: string | null = allGames[0]?.id ?? null;

  const skipLink = document.createElement('a');
  skipLink.className = 'skip-link';
  skipLink.href = '#hub-stage';
  skipLink.textContent = 'Sahneye atla';

  const layout = document.createElement('div');
  layout.className = 'hub-layout';

  const sidebar = document.createElement('aside');
  sidebar.className = 'hub-sidebar';
  sidebar.setAttribute('aria-label', 'Oyun kataloğu');

  const brand = document.createElement('div');
  brand.className = 'hub-brand';

  const brandMark = document.createElement('div');
  brandMark.className = 'brand-mark';
  brandMark.append(createIcon('logoMark', { size: 20 }));

  const brandCopy = document.createElement('div');
  brandCopy.className = 'brand-copy';
  brandCopy.innerHTML = `
    <h1>2D Basic Games</h1>
    <p>İzole Arcade Switcher</p>
  `;
  brand.append(brandMark, brandCopy);

  const searchField = document.createElement('div');
  searchField.className = 'search-field';

  const searchIcon = createIcon('search', { size: 15, className: 'search-icon' });

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.name = 'game-search';
  searchInput.autocomplete = 'off';
  searchInput.spellcheck = false;
  searchInput.className = 'search-input';
  searchInput.placeholder = 'Oyun veya etiket ara…';
  searchInput.setAttribute('aria-label', 'Oyun ara');

  const searchKbd = document.createElement('kbd');
  searchKbd.className = 'search-kbd';
  searchKbd.setAttribute('aria-hidden', 'true');
  searchKbd.textContent = '/';

  searchField.append(searchIcon, searchInput, searchKbd);

  const tagBar = document.createElement('div');
  tagBar.className = 'tag-bar';
  tagBar.setAttribute('role', 'group');
  tagBar.setAttribute('aria-label', 'Etiket filtreleri');

  const listEl = document.createElement('div');
  listEl.className = 'game-list';

  const footer = document.createElement('div');
  footer.className = 'rail-footer';
  footer.innerHTML = `<span>${allGames.length} oyun</span><span>Vite MPA · iframe</span>`;

  sidebar.append(brand, searchField, tagBar, listEl, footer);

  const mainStage = document.createElement('main');
  mainStage.className = 'hub-main';

  layout.append(sidebar, mainStage);
  app.append(skipLink, layout);

  const player = new HubPlayer(mainStage);

  const renderTags = (): void => {
    tagBar.innerHTML = '';
    if (allTags.length === 0) {
      return;
    }

    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = `tag-pill${activeTag === null ? ' is-active' : ''}`;
    allBtn.textContent = 'Tümü';
    allBtn.setAttribute('aria-pressed', String(activeTag === null));
    allBtn.addEventListener('click', () => {
      activeTag = null;
      renderTags();
      renderList();
    });
    tagBar.append(allBtn);

    for (const tag of allTags) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isSelected = activeTag === tag;
      btn.className = `tag-pill${isSelected ? ' is-active' : ''}`;
      btn.textContent = tag;
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.addEventListener('click', () => {
        activeTag = activeTag === tag ? null : tag;
        renderTags();
        renderList();
      });
      tagBar.append(btn);
    }
  };

  const selectGame = (game: GameManifest | null): void => {
    selectedId = game?.id ?? null;
    player.selectGame(game);
    renderList();
  };

  const renderList = (): void => {
    listEl.innerHTML = '';
    const visible = filterGames(allGames, searchQuery, activeTag);

    if (allGames.length === 0) {
      const hint = document.createElement('div');
      hint.className = 'rail-catalog-hint';
      hint.append(createIcon('folderCode', { size: 16 }));
      const hintText = document.createElement('span');
      hintText.textContent = 'Katalog boş. İlk oyun eklendiğinde burada listelenecek.';
      hint.append(hintText);
      listEl.append(hint);
      return;
    }

    if (visible.length === 0) {
      const noMatch = document.createElement('div');
      noMatch.className = 'rail-catalog-hint';
      const text = document.createElement('span');
      text.textContent = 'Aramayla eşleşen oyun bulunamadı.';
      noMatch.append(text);
      listEl.append(noMatch);
      return;
    }

    for (const game of visible) {
      const isSelected = selectedId === game.id;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `game-card${isSelected ? ' is-selected' : ''}`;
      if (isSelected) {
        card.setAttribute('aria-current', 'true');
      }

      const head = document.createElement('div');
      head.className = 'game-card-head';

      const title = document.createElement('h3');
      title.textContent = game.title;

      const ratio = document.createElement('span');
      ratio.className = 'game-card-ratio';
      ratio.textContent = game.aspectRatio;
      head.append(title, ratio);

      const desc = document.createElement('p');
      desc.textContent = game.description;

      const tagsRow = document.createElement('div');
      tagsRow.className = 'game-card-tags';
      for (const tag of game.tags) {
        const chip = document.createElement('span');
        chip.className = 'game-card-tag';
        chip.textContent = tag;
        tagsRow.append(chip);
      }

      card.append(head, desc, tagsRow);
      card.addEventListener('click', () => selectGame(game));
      listEl.append(card);
    }
  };

  let swallowSlashInput = false;

  searchInput.addEventListener('beforeinput', (event: InputEvent) => {
    if (swallowSlashInput && event.data === '/') {
      event.preventDefault();
      swallowSlashInput = false;
    }
  });

  searchInput.addEventListener('input', () => {
    if (swallowSlashInput && searchInput.value === '/') {
      searchInput.value = '';
      swallowSlashInput = false;
      return;
    }
    searchQuery = searchInput.value;
    renderList();
  });

  searchInput.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      if (searchInput.value) {
        searchInput.value = '';
        searchQuery = '';
        renderList();
      } else {
        searchInput.blur();
      }
    }
  });

  window.addEventListener('keyup', (event: KeyboardEvent) => {
    if (event.key === '/') {
      swallowSlashInput = false;
    }
  });

  window.addEventListener('keydown', (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }

    if (event.key === '/' && !isTypingTarget(event.target)) {
      event.preventDefault();
      swallowSlashInput = true;
      searchInput.focus();
      window.setTimeout(() => {
        swallowSlashInput = false;
      }, 150);
      return;
    }

    if (isTypingTarget(event.target)) {
      return;
    }

    switch (event.key.toLowerCase()) {
      case ' ':
        event.preventDefault();
        player.togglePause();
        break;
      case 'r':
        event.preventDefault();
        player.resetGame();
        break;
      case '1':
        player.setSpeed(0.5);
        break;
      case '2':
        player.setSpeed(1);
        break;
      case '3':
        player.setSpeed(2);
        break;
      case 'v':
        player.toggleFrameMode();
        break;
      case 'f':
        void player.toggleFullscreen();
        break;
    }
  });

  renderTags();
  selectGame(allGames[0] ?? null);
}

bootstrap();
