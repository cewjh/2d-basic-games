import './styles.css';
import type { GameManifest } from '@games/core';
import { HubPlayer } from './player';
import { collectTags, filterGames, loadGames } from './registry';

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

  const layout = document.createElement('div');
  layout.className = 'hub-layout';

  const sidebar = document.createElement('aside');
  sidebar.className = 'hub-sidebar';

  const brand = document.createElement('div');
  brand.className = 'hub-brand';
  brand.innerHTML = `
    <h1>2D Basic Games</h1>
    <p>İzole Multi-Game Switcher Hub</p>
  `;

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'search-input';
  searchInput.placeholder = 'Oyun veya etiket ara…';
  searchInput.setAttribute('aria-label', 'Oyun ara');

  const tagBar = document.createElement('div');
  tagBar.className = 'tag-bar';

  const listEl = document.createElement('div');
  listEl.className = 'game-list';

  sidebar.append(brand, searchInput, tagBar, listEl);

  const mainStage = document.createElement('main');
  mainStage.className = 'hub-main';

  layout.append(sidebar, mainStage);
  app.append(layout);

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
    allBtn.addEventListener('click', () => {
      activeTag = null;
      renderTags();
      renderList();
    });
    tagBar.append(allBtn);

    for (const tag of allTags) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `tag-pill${activeTag === tag ? ' is-active' : ''}`;
      btn.textContent = tag;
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
      const empty = document.createElement('div');
      empty.className = 'sidebar-empty';
      empty.textContent =
        'Henüz oyun eklenmedi — games/<slug>/game.manifest.json eklendiğinde otomatik görünür.';
      listEl.append(empty);
      return;
    }

    if (visible.length === 0) {
      const noMatch = document.createElement('div');
      noMatch.className = 'sidebar-empty';
      noMatch.textContent = 'Filtreye uygun oyun bulunamadı.';
      listEl.append(noMatch);
      return;
    }

    for (const game of visible) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `game-card${selectedId === game.id ? ' is-selected' : ''}`;

      const title = document.createElement('h3');
      title.textContent = game.title;

      const desc = document.createElement('p');
      desc.textContent = game.description;

      const meta = document.createElement('div');
      meta.className = 'game-card-meta';
      meta.textContent = `${game.aspectRatio} • ${game.tags.join(', ')}`;

      card.append(title, desc, meta);
      card.addEventListener('click', () => selectGame(game));
      listEl.append(card);
    }
  };

  searchInput.addEventListener('input', () => {
    searchQuery = searchInput.value;
    renderList();
  });

  renderTags();
  selectGame(allGames[0] ?? null);
}

bootstrap();
