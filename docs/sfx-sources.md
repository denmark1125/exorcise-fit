# Sound and music sources

## Sound effects (CC0 public domain: free for commercial use, no attribution required)

Source: BigSoundBank.com (Joseph Sardin), licence CC0 1.0: https://bigsoundbank.com/licenses.html
Downloaded 2026-11-28. Trimmed, faded and loudness-normalised locally, then placed in `public/sfx/`.

| Game file | Original sound | Download URL |
|---|---|---|
| drum_down.mp3 | Medium tom, #1 (#2333) | https://bigsoundbank.com/UPLOAD/mp3/2333.mp3 |
| drum_up.mp3 | High pitched tom, #1 (#2329) | https://bigsoundbank.com/UPLOAD/mp3/2329.mp3 |
| drum_big.mp3 | Bass Tom, #1 (#2338) | https://bigsoundbank.com/UPLOAD/mp3/2338.mp3 |
| block.mp3 | Block "Meinl" in wood (#466), first hit | https://bigsoundbank.com/block-meinl-in-wood-s0466.html |
| gong_small.mp3 | Gong, sweet (#1482) | https://bigsoundbank.com/UPLOAD/mp3/1482.mp3 |
| gong_big.mp3 | Gong, very strong (#1485) | https://bigsoundbank.com/UPLOAD/mp3/1485.mp3 |
| cymbal.mp3 | Cymbale 8" #3 (#2322) | https://bigsoundbank.com/UPLOAD/mp3/2322.mp3 |
| firecracker.mp3 | Exploding bang-snaps (#550) | https://bigsoundbank.com/UPLOAD/mp3/0550.mp3 |
| sticks.mp3 | Drumsticks #1 (#1488) | https://bigsoundbank.com/UPLOAD/mp3/1488.mp3 |

## Music (AI-generated with Google Lyria)

Every file in `public/music/` was generated for this project with Google Lyria through the Gemini API (paid account). All tracks are instrumental, with no vocals. Google's Gemini API terms state that Google does not claim ownership of generated content. Each file carries Google's inaudible SynthID watermark, which marks it as AI-generated.

The prompts asked for a Taiwanese temple-fair electronic style: electronic kick and clap, festival gongs, small cymbals, wood block, and a suona and erhu lead in a pentatonic scale. No existing song was named or used as a reference.

| File | Used for | Model | Length |
|---|---|---|---|
| music/stop1.mp3 | Stop 1 | Lyria 3.5 | 122.6 s |
| music/stop2.mp3 | Stop 2 and the Palanquin Duet (a street-parade feel) | Lyria 3.5 | 127.3 s |
| music/stop3.mp3 | Stop 3, the boss (night-time, minor pentatonic) | Lyria 3.5 | 127.8 s |
| music/map_ambient.mp3 | Map screen, looping | Lyria 3 Clip | 28.8 s |
| music/jingle_clear.mp3 | Stop cleared | Lyria 3 Clip | 7.0 s |
| music/jingle_allclear.mp3 | All three Stops cleared | Lyria 3 Clip | 9.5 s |
| music/jingle_ko.mp3 | Knocked out ("try again") | Lyria 3 Clip | 5.8 s |

### Post-processing (done locally with ffmpeg)

The music is the game's metronome: one bar equals one squat.
- Each Stop track was measured (81.0, 80.0 and 82.0 BPM) and time-stretched to exactly 80 BPM with ffmpeg `atempo`, which keeps the pitch. That makes one bar exactly 3.0 s.
- The first downbeat was moved to 0 s, and the loudness normalised to −15 LUFS.
- Check: the kick on each bar lands within a median of 22–29 ms of k × 3.0 s.
- The map ambience was crossfaded end to start so it loops without a seam.
- Each jingle was cut from the ending of its generated clip.
