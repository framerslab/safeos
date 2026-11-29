# A steady Lost and Found recording

Before: the page as the recording of Lost and Found's wide dark variant failed with "The possible sighting did not stay in frame for 2.5 seconds", in Pictures run 46241245699 (job 141278310620) on commit 438ea49, which has master's recorder and app with lines that write the time of each step. It is the recorder's screenshot at the failure, cut to the recording's crop (640 by 400 CSS px at 3×, from 60 px below the top) and halved. The entry is the one the run holds, but its first held frame came at 9.80 seconds, after the nine-second run had ended.

After: the poster of the same variant from Pictures run 46301747440 on commit 601b2ceb78157d777c686f9e7d3406a0f787c802, which this change imports, halved. The poster is the run's first held frame, at 5.06 seconds; the entry's pictures came in 0.05 seconds after the possible sighting, at 3.14 seconds.

- `before/lost-found-wide-dark-failed.png`: the failing run's held entry, 9.80 seconds in.
- `after/lost-found-wide-dark-poster.png`: the imported run's first held frame, 5.06 seconds in.
