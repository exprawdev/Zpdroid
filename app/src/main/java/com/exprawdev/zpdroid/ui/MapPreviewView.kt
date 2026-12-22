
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

    init {
        setBackgroundColor(Color.rgb(10, 18, 32))

        mapWebView.settings.javaScriptEnabled = true
        mapWebView.settings.domStorageEnabled = true
        mapWebView.settings.loadsImagesAutomatically = true
        mapWebView.settings.mixedContentMode =
            android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW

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

    private val mapHtml = """
        <!DOCTYPE html>
        <html>
        <head>
            <meta name="viewport"
                content="width=device-width, initial-scale=1.0, maximum-scale=1.0">

            <link rel="stylesheet"
                href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>

            <script
                src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js">
            </script>

            <style>
                html, body {
                    margin: 0;
                    padding: 0;
                    width: 100%;
                    height: 100%;
                    overflow: hidden;
                    background: #0a1220;
                }

                #map {
                    width: 100%;
                    height: 100%;
                    background: #0a1220;
                }

                .leaflet-control-attribution {
                    background: rgba(10, 18, 32, 0.75) !important;
                    color: #b8c7d9 !important;
                    font-size: 9px !important;
                    border-radius: 4px 0 0 0;
                }

                .leaflet-control-attribution a {
                    color: #64b5f6 !important;
                }

                .leaflet-control-attribution img,
                .leaflet-control-attribution a[href*="leafletjs"] {
                    display: none !important;
                }

                .leaflet-control-attribution {
                    padding-left: 4px !important;
                }

                .leaflet-control-zoom {
                    display: none !important;
                }
            </style>
        </head>

        <body>
            <div id="map"></div>

            <script>
                var map = L.map('map', {
                    zoomControl: false,
                    attributionControl: true
                }).setView([-2.5, 118.0], 4);

                L.tileLayer(
                    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                    {
                        maxZoom: 19,
                        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'
                    }
                ).addTo(map);

                window.addEventListener('resize', function() {
                    map.invalidateSize(true);
                });
            </script>
        </body>
        </html>
    """.trimIndent()
}
