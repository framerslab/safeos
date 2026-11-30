# A steady Lost and Found recording

Before: the page as the recording of Lost and Found's wide dark variant failed with "The possible sighting did not stay in frame for 2.5 seconds", in Pictures run 46241245699 (job 141278310620) on commit 438ea49, which has master's recorder and app with lines that write the time of each step. It is the recorder's screenshot at the failure, cut to the recording's crop (640 by 400 CSS px at 3×, from 60 px below the top) and halved. The entry is the one the run holds, but its first held frame came at 9.80 seconds, after the nine-second run had ended.

After: the poster of the same variant from Pictures run 46313850316 on commit 494a9d7c1cc9ed351b60f53e5ff03d9acb74c74b, which this change imports, halved. The poster is the run's first held frame, at 5.32 seconds; the possible sighting came at 3.33 seconds and the entry's pictures 0.29 seconds after it.

- `before/lost-found-wide-dark-failed.png`: the failing run's held entry, 9.80 seconds in.
- `after/lost-found-wide-dark-poster.png`: the imported run's first held frame, 5.32 seconds in.
