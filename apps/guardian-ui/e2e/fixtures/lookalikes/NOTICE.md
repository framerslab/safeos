# Look-alike clips and photos: sources and licences

The files in this folder are test inputs for the job "Compare Lost and Found
with look-alikes" (`.github/workflows/lost-found-lookalikes.yml`,
`apps/guardian-ui/scripts/lost-found-lookalikes.mjs`). They are not served by
the site and appear on no page. None of them is under the repository's MIT
licence: the MIT licence in `LICENSE` covers the code, and each file below
keeps its own licence. Their full records (title, author, page, date,
licence, the original's size and SHA-1, the changes made, and each file's
SHA-256) are in `clips.json`, with links to each file’s Wikimedia Commons page.

| File | Source | Author | Licence | Changes |
|---|---|---|---|---|
| `l1-burmese-studio.jpg` | "BurMau Vega Star, champagne burmese kitten", [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:BurMau_Vega_Star,_champagne_burmese_kitten.jpg) | Sergey Lubov (http://www.fancycats.ru/) | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). This file stays under CC BY-SA 3.0 | Resized to 540 by 360 px; re-encoded as JPEG |
| `l2-burmese-dark.jpg` | "Male Chocolate Burmese Cat", [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Male_Chocolate_Burmese_Cat.jpg) | Psypherium | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | Resized to 480 by 360 px; re-encoded as JPEG |
| `l3-burmese-garden.jpg` | "Felicia in the garden", [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Felicia_in_the_garden_(6042764989).jpg), from [Flickr](https://www.flickr.com/photos/dirigentens/6042764989/) | Mikael Moiner | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | Resized to 360 by 360 px; re-encoded as JPEG |
| `l4-cream-cat.mp4` | "Cream Colored Cat 2026-08-08 1" and "Cream Colored Cat 2026-08-08 2", Wikimedia Commons ([1](https://commons.wikimedia.org/wiki/File:Cream_Colored_Cat_2026-08-08_1.webm), [2](https://commons.wikimedia.org/wiki/File:Cream_Colored_Cat_2026-08-08_2.webm)) | Yelderberry | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). This adapted clip is licensed CC BY-SA 4.0 | The two clips joined, set to 15 frames a second, placed in a grey 640 by 480 px frame, sound removed, re-encoded as H.264 |
| `l5-two-dogs.mp4` | "Glen the Labrador Retriever with Pebbles the Boxer" ("Best Friends" on [Flickr](https://www.flickr.com/photos/andreboeni/50012488172/)), [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Glen_the_Labrador_Retriever_with_Pebbles_the_Boxer.webm) | Andrew Bone | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/) | Set to 15 frames a second, cut to its middle 640 by 480 px, sound removed, re-encoded as H.264 |
| `l6-empty-carpet.jpg` | "Female Champagne Burmese Kitten", [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Female_Champagne_Burmese_Kitten.jpg) | Psypherium | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | A cut of the carpet below the kitten, with no animal in it, resized to 480 by 360 px; re-encoded as JPEG |
| `l7-person-walking.mp4` | “Walking in the sands”, [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Walking_in_the_sands.webm), from [YouTube](https://www.youtube.com/watch?v=ib42JG2-CKo) | sgu18ify | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | Cropped around the walker and graded in cream and brown, 15 frames a second, sound removed, re-encoded as H.264 |

The job also plays the home page's sample clip,
`apps/guardian-ui/public/home/sample-clip.mp4` (CC0 1.0, its record in
`sample-clip.json` beside it). Inside the job, each still is made into a clip
in which it crosses a grey frame; those clips are made on the runner for the
run and are not kept or shared.

## Left out

- "Buddy the Dog & Socks the Cat" (Wikimedia Commons, public domain as a work
  of the US Government): its Commons categories show that people, children
  among them, appear in the video. L7 covers the case with one person.
- The "Seven month old Siamese-Tabby kitten" photos and the "8 month old
  Siamese Tabby kitten" clips (CC BY-SA 4.0): their licence allows them here,
  but they would be a second true pet, photographed on one day and filmed on
  another. They wait until someone has looked and confirmed that both show
  the same kitten.
- A clip of a beige object (a cushion or a bag in the kitten's colours): the
  set has none, since no such clip under CC0 or CC BY was found or filmed.
  `l6-empty-carpet.jpg` covers a background in those colours with no animal.
