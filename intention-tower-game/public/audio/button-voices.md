# Offline talking-button words

The four `button-{food,catnip}-{zh,en}.wav` assets say 食物 / 猫薄荷 and
Food / Catnip. Generated using ordinary eSpeak NG 1.52.0 formant voices
`cmn` / `en-us`, not recordings or imitations of a person.
Reproduce with `scripts/generate-button-audio.mjs` and a separately installed
eSpeak NG (`ESPEAK_NG` executable and optional `ESPEAK_DATA_PATH` data parent).
The engine and its data are not bundled.

Source: Debian trixie eSpeak NG 1.52.0+dfsg-5, SHA256 verified against the
Debian-signed package index. Upstream engine license is GPLv3:
https://github.com/espeak-ng/espeak-ng/blob/master/COPYING
https://espeak.sourceforge.net/license.html

GPLv3 section 2 covers generated output only if its content itself constitutes
a covered work. Our interpretation is that these ordinary short words,
synthesized as sound, do not incorporate copyrighted engine program/data;
we therefore distribute only the WAV outputs. This is not an upstream blanket
license exception, nor a claim that the engine is public domain.
