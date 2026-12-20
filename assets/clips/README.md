# Video clips (optional)

Drop MP4 clips (H.264, 1920x1080, 8 seconds or less) in subfolders here and list each one in `clips.json`. A clip plays when its event happens.

`clips.json` ships empty. An entry looks like this:

```json
[
  { "file": "steal/my-steal-clip.mp4", "events": ["stolen"], "gangs": [], "audio": true, "weight": 1, "mode": "full" },
  { "file": "raid/rain-deer-raid.mp4", "events": ["raid"], "gangs": ["RAIN-DEER"], "audio": true, "weight": 1, "mode": "full" }
]
```

- `events`: any of `raid`, `secured`, `stolen`, `locked`, `wipedOut`, `swapped`, `recap`.
- `gangs`: leave empty for any gang, or list gang names to only play for those.
- `mode`: `full` (full screen with bars) or `pip` (picture in picture).
