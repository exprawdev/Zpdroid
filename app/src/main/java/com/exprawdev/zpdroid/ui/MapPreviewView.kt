
package com.exprawdev.zpdroid.ui

import android.content.Context
import android.graphics.Color
import android.view.MotionEvent
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout

class MapPreviewView(context: Context) : FrameLayout(context) {

    private val map = WebView(context)

    init {
        setBackgroundColor(Color.TRANSPARENT)
        clipToOutline = true

        map.apply {
            setBackgroundColor(Color.rgb(5, 17, 38))

            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.loadsImagesAutomatically = true
            settings.userAgentString =
                "${settings.userAgentString} Zpdroid/0.1.0"

            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(
                    view: WebView?,
                    url: String?
                ) {
                    super.onPageFinished(view, url)

                    view?.evaluateJavascript(
                        "setTimeout(function(){ map.invalidateSize(true); }, 250);",
                        null
                    )
                }
            }

            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            overScrollMode = OVER_SCROLL_NEVER

            setOnTouchListener { view, event ->
                if (
                    event.action == MotionEvent.ACTION_DOWN ||
                    event.action == MotionEvent.ACTION_MOVE
                ) {
                    view.parent?.requestDisallowInterceptTouchEvent(true)
                }
                false
            }
        }

        addView(
            map,
            LayoutParams(
                LayoutParams.MATCH_PARENT,
                LayoutParams.MATCH_PARENT
            )
        )

        loadMap()
    }

    private fun loadMap() {
        val html = """
            <!DOCTYPE html>
            <html>
            <head>
                <meta name="viewport"
                    content="width=device-width, initial-scale=1.0">

                <link rel="stylesheet"
                    href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>

                <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>

                <style>
                    html, body, #map {
                        width: 100%;
                        height: 100%;
                        margin: 0;
                        padding: 0;
                        overflow: hidden;
                        background: #051126;
                    }

                    .leaflet-container {
                        background: #051126;
                        font-family: sans-serif;
                    }

                    .leaflet-control-attribution {
                        font-size: 9px;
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
                        'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
                        {
                            subdomains: 'abcd',
                            maxZoom: 19,
                            attribution:
                                '&copy; OpenStreetMap contributors &copy; CARTO'
                        }
                    ).addTo(map);

                    window.zoomIn = function() {
                        map.zoomIn();
                    };

                    window.zoomOut = function() {
                        map.zoomOut();
                    };

                    window.addEventListener('resize', function() {
                        map.invalidateSize(true);
                    });
                </script>
            </body>
            </html>
        """.trimIndent()

        map.loadDataWithBaseURL(
            "https://www.openstreetmap.org/",
            html,
            "text/html",
            "UTF-8",
            null
        )
    }

    fun zoomIn() {
        map.evaluateJavascript("window.zoomIn()", null)
    }

    fun zoomOut() {
        map.evaluateJavascript("window.zoomOut()", null)
    }
}
