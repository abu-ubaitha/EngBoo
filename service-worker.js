const CACHE_NAME = 'engboo-v4';
const ASSETS = [
  './',
  './index.html',
  './Games.html',
  './Courses.html',
  './Rankings.html',
  './Profile.html',
  './About.html',
  './styles.css',
  './page-base.css',
  './app-shell.css',
  './dashboard.css',
  './games.css',
  './courses.css',
  './rankings.css',
  './profile.css',
  './recommendations.css',
  './app.js',
  './storage.js',
  './attempts.js',
  './recommendations.js',
  './stats.js',
  './wallet.js',
  './questions/hangman-words.js',
  './nav-shell.js',
  './dashboard.js',
  './course-preview.js',
  './games.js',
  './courses.js',
  './rankings.js',
  './profile.js',
  './config.js',
  './manifest.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))
    ))
  );
});

self.addEventListener('fetch', event => {
  event.respondWith(
    caches.match(event.request).then(response => response || fetch(event.request))
  );
});
