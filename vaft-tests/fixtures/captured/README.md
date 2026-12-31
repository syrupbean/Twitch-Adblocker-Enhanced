Put REAL Twitch playlists here. They are picked up automatically by tests/08-captured-playlists.test.mjs.

Name each file by what it is:
  ad-<anything>.m3u8     taken during an ad break
  clean-<anything>.m3u8  a normal live playlist
  ended-<anything>.m3u8  the final playlist of a broadcast (has #EXT-X-ENDLIST)

Capture: DevTools (F12) -> Network -> filter "m3u8" -> click the media-playlist request -> Response tab -> copy everything.
Playlists can contain tokens in their URLs; blank out anything account-specific before sharing a fixture.
