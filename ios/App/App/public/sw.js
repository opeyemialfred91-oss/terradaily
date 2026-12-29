/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-c7673f99'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "privacypolicy.html",
    "revision": "2a761bbd01f2170f5c9dbf330c635a3c"
  }, {
    "url": "index.html",
    "revision": "35e86b9c592a801fb1c160aecce497d9"
  }, {
    "url": "favicon.ico",
    "revision": "96e70148cce49e5ce2ac890ae1488c5e"
  }, {
    "url": "assets/web-vRFrC1UD.js",
    "revision": null
  }, {
    "url": "assets/web-bP1DLByi.js",
    "revision": null
  }, {
    "url": "assets/web-DjOHXzeT.js",
    "revision": null
  }, {
    "url": "assets/web-CUd6TfcH.js",
    "revision": null
  }, {
    "url": "assets/web-BHzKNRhb.js",
    "revision": null
  }, {
    "url": "assets/web-2oMGRf89.js",
    "revision": null
  }, {
    "url": "assets/index-mxEVGJC9.js",
    "revision": null
  }, {
    "url": "assets/index-DSfrS60j.css",
    "revision": null
  }, {
    "url": "assets/WorldMapsView-Bp8PX4d-.css",
    "revision": null
  }, {
    "url": "assets/WorldMapsView-BnBPTMkS.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "6f01589287b094f41238b8f16a611c1a"
  }, {
    "url": "pwa-192x192.png",
    "revision": "387c2f21e0fb62316511e2a1471b2dca"
  }, {
    "url": "pwa-512x512.png",
    "revision": "d18586d8f3236a90128b3a7f87451d73"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "c246400cd340fb69e68e95021cd2d984"
  }, {
    "url": "manifest.webmanifest",
    "revision": "a46388e2ee0518875d5a2bd409b62a51"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/__\//, /^\/maplibre-gl-worker\.mjs$/, /^\/sw\.js$/, /^\/manifest\.webmanifest$/]
  }));
  workbox.registerRoute(({
    sameOrigin,
    url
  }) => sameOrigin && url.pathname.startsWith("/api/"), new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(({
    url
  }) => url.pathname.startsWith("/__/") || /(?:^|\.)(firestore|identitytoolkit|securetoken|firebaseinstallations|firebase)\.googleapis\.com$/i.test(url.hostname) || /(?:^|\.)(apis\.google\.com|accounts\.google\.com|appleid\.apple\.com)$/i.test(url.hostname), new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(({
    sameOrigin,
    url
  }) => sameOrigin && url.pathname.startsWith("/assets/") && /\.(?:png|jpe?g|webp|svg|gif)$/i.test(url.pathname), new workbox.CacheFirst({
    "cacheName": "static-images-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 40,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/api\.open-meteo\.com\/.*/i, new workbox.NetworkFirst({
    "cacheName": "weather-forecast-cache",
    "networkTimeoutSeconds": 6,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 12,
      maxAgeSeconds: 21600
    }), new workbox.CacheableResponsePlugin({
      statuses: [200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/tiles\.openfreemap\.org\/.*/i, new workbox.StaleWhileRevalidate({
    "cacheName": "openfreemap-tiles-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 160,
      maxAgeSeconds: 604800
    }), new workbox.CacheableResponsePlugin({
      statuses: [200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/s3\.amazonaws\.com\/elevation-tiles-prod\/terrarium\/.*/i, new workbox.CacheFirst({
    "cacheName": "terrain-dem-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 120,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/tiles\.maps\.eox\.at\/.*/i, new workbox.CacheFirst({
    "cacheName": "satellite-tiles-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 160,
      maxAgeSeconds: 2592000
    }), new workbox.CacheableResponsePlugin({
      statuses: [200]
    })]
  }), 'GET');

}));
