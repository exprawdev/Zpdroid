
package com.exprawdev.zpdroid.ui

import android.content.Context
import android.graphics.Color
import android.view.MotionEvent
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

class MapPreviewView(context: Context) : FrameLayout(context) {

    private val mapWebView = WebView(context)

    private val mapHtml = """
        <!DOCTYPE html>
        <html>
        <head>
            <meta name="viewport"
                content="width=device-width, initial-scale=1.0,
                maximum-scale=1.0, user-scalable=no">

            <link rel="stylesheet"
                href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">

            <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

            <style>
                * {
                    box-sizing: border-box;
                }

                html, body, #map {
                    margin: 0;
                    padding: 0;
                    width: 100%;
                    height: 100%;
                    overflow: hidden;
                    background: #0a1220;
                }

                .leaflet-control-zoom,
                .leaflet-control-attribution {
                    display: none !important;
                }

                .map-error {
                    position: absolute;
                    inset: 0;
                    display: none;
                    align-items: center;
                    justify-content: center;
                    background: #0a1220;
                    color: #aabbd0;
                    font: 14px sans-serif;
                    text-align: center;
                    padding: 24px;
                    z-index: 1000;
                }
            </style>
        </head>

        <body>
            <div id="map"></div>
            <div id="mapError" class="map-error">
                Map unavailable. Check your internet connection.
            </div>

            <script>
                var map = null;
                var tileLayer = null;
                var loadedTiles = 0;
                var failedTiles = 0;

                function showError() {
                    if (loadedTiles === 0 && failedTiles > 0) {
                        document.getElementById('mapError').style.display =
                            'flex';
                    }
                }

                function initializeMap() {
                    if (typeof L === 'undefined') {
                        showError();
                        return;
                    }

                    map = L.map('map', {
                        zoomControl: false,
                        attributionControl: true,
                        preferCanvas: true
                    }).setView([-2.5, 118.0], 4);

                    tileLayer = L.tileLayer(
                        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                        {
                            maxZoom: 19,
                            attribution:
                            '&copy; OpenStreetMap contributors',
                            crossOrigin: true
                        }
                    );

                    tileLayer.on('tileload', function() {
                        loadedTiles++;
                        document.getElementById('mapError').style.display =
                            'none';
                    });

                    tileLayer.on('tileerror', function() {
                        failedTiles++;
                        if (loadedTiles === 0) {
                            setTimeout(showError, 1500);
                        }
                    });

                    tileLayer.addTo(map);

                    setTimeout(function() {
                        map.invalidateSize(true);
                    }, 300);

                    setTimeout(function() {
                        map.invalidateSize(true);
                    }, 1000);
                }

                window.addEventListener('resize', function() {
                    if (map) {
                        map.invalidateSize(true);
                    }
                });

                window.addEventListener('orientationchange', function() {
                    setTimeout(function() {
                        if (map) map.invalidateSize(true);
                    }, 500);
                });

                initializeMap();
            </script>
        </body>
        </html>
    """.trimIndent()

    init {
        setBackgroundColor(Color.rgb(10, 18, 32))

        mapWebView.settings.javaScriptEnabled = true
        mapWebView.settings.domStorageEnabled = true
        mapWebView.settings.loadsImagesAutomatically = true
        mapWebView.settings.useWideViewPort = true
        mapWebView.settings.loadWithOverviewMode = true

        mapWebView.setBackgroundColor(Color.rgb(10, 18, 32))
        mapWebView.webChromeClient = WebChromeClient()

        mapWebView.webViewClient = object : WebViewClient() {
            override fun onPageFinished(
                view: WebView?,
                url: String?
            ) {
                super.onPageFinished(view, url)

                mapWebView.evaluateJavascript(
                    "if(window.map){map.invalidateSize(true);}",
                    null
                )
            }
        }

        addView(
            mapWebView,
            LayoutParams(
                LayoutParams.MATCH_PARENT,
                LayoutParams.MATCH_PARENT
            )
        )

        mapWebView.loadDataWithBaseURL(
            "https://www.openstreetmap.org/",
            mapHtml,
            "text/html",
            "UTF-8",
            null
        )
    }

    override fun onInterceptTouchEvent(
        event: MotionEvent
    ): Boolean {
        parent?.requestDisallowInterceptTouchEvent(true)
        return false
    }

    fun zoomIn() {
        mapWebView.evaluateJavascript(
            "if(window.map){map.zoomIn();}",
            null
        )
    }

    fun zoomOut() {
        mapWebView.evaluateJavascript(
            "if(window.map){map.zoomOut();}",
            null
        )
    }
}
