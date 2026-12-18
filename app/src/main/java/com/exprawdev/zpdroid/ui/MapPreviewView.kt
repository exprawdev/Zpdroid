package com.exprawdev.zpdroid.ui

import android.content.Context
import android.graphics.Color
import android.view.MotionEvent
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.widget.FrameLayout

class MapPreviewView(context: Context) : FrameLayout(context) {

    private val map = WebView(context)

    init {
        setBackgroundColor(Color.TRANSPARENT)
        clipToOutline = true

        map.apply {
            setBackgroundColor(Color.TRANSPARENT)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            webChromeClient = WebChromeClient()
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false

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
                    }
                </style>
            </head>

            <body>
                <div id="map"></div>

                <script>
                    var map = L.map('map', {
                        zoomControl: false
                    }).setView([-2.5, 118.0], 4);

                    L.tileLayer(
                        'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
                        {
                            maxZoom: 19,
                            attribution: '&copy; OpenStreetMap contributors'
                        }
                    ).addTo(map);

                    window.zoomIn = function() {
                        map.zoomIn();
                    };

                    window.zoomOut = function() {
                        map.zoomOut();
                    };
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
