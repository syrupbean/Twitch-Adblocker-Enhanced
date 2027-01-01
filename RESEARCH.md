# Research

This page covers why Twitch Adblocker Enhanced exists, how it is tested, and what has been learned along the way. It does not go into technical detail.

## The question

Why do so many Twitch ad blockers work for a while and then stop, and what would make one dependable over time?

## The research behind it

**1. Trying what already existed.** The project began with about a year of using different Twitch ad blockers and noting where each one fell short: ads getting through, black screens, freezes, and lost video quality.

**2. Studying the open-source projects.** The work of pixeltris, cleanlock, Helli24, ryanbr, GosuDRM, and arthurbolsoni was reviewed to understand what each one does well, which problems they share, and how they responded when Twitch changed.

**3. Learning how ad breaks behave.** Recordings of real ad breaks were examined from start to finish, including breaks at the start of a stream and in the middle of one. This showed that the moments just before and after an ad cause as many problems as the ad itself.

**4. Learning how streams end.** A finished stream, a short connection problem, and a streamer reconnecting can look almost the same at first. Telling them apart was needed to stop the last few seconds from replaying, without cutting off a stream that is still live.

**5. Finding what slows the browser down.** The script was measured while no ads were playing, because that is most of the time people spend watching. This showed where it was doing unnecessary work, which was then removed.

**6. Testing ideas before using them.** Changes are tried against simulated and recorded ad breaks first. Some ideas that looked like improvements turned out to make things worse. One would have treated every normal stream as an endless ad break, so it was dropped before it reached anyone.

**7. Following user reports.** Problems reported across the Twitch ad-blocking community help show whether something affects one person or everyone, and which problems matter most.

## What we found

- **Change is the main challenge.** Twitch updates often, and something that works one week may not work the next.
- **Results differ between viewers.** Two people watching the same channel can have different experiences, so one person's success or failure doesn't tell the whole story.
- **Blocking the ad is only half the job.** Many complaints are about what happens around it: a black screen, a frozen picture, repeated seconds, or quality that stays low afterwards.
- **Maintenance matters most.** Projects tend to fade because fixes stop arriving, not because the original idea was poor.

## How it is tested

- **Daily viewing.** More than 300 hours of use across the script's versions.
- **Automated checks.** A set of tests is run before every update.
- **Recorded ad breaks.** The script was tested against 14 real ad breaks, recorded between November 8 and December 3, 2026 by ryanbr's project.

## Results

| Test | Result |
|---|---|
| Ads that got through in the 14 recorded ad breaks | 0 |
| Normal viewing mistaken for an ad break in those recordings | 0 |
| CPU usage when no ads are playing, compared with the previous version | About one third lower |

These results are for version 68.25.0. The ad breaks were replayed in a simulation, and CPU usage was measured on a test page, not on Twitch itself.

## Limits

- Recorded ad breaks show how Twitch worked when they were recorded. They can't predict future changes.
- Results on live Twitch vary with the account, region, browser, and channel.
- No ad blocker can guarantee that it will always work.

## How you can help

If something goes wrong, please [open an issue](https://github.com/syrupbean/Twitch-Adblocker-Enhanced/issues) with the channel, the time, your browser, and the script version. Reports from different viewers are the most useful research there is.

## Acknowledgements

This project builds on research shared openly by pixeltris, Helli24, ryanbr, cleanlock, arthurbolsoni, GosuDRM, and xBandaku. See [Credits and Acknowledgements](README.md#credits-and-acknowledgements).
