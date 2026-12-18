# Plus health report

Checked 2026-12-18 23:33 UTC after the refresh. **47 green, 3 yellow, 0 red.**

## Yellow: working with gaps (3)

| State | Declarations | Why |
|---|---:|---|
| Colorado (CO) | 117 | Collecting from the state source failed on this run and on the retry (Colorado adapter: scrape failed (RuntimeError: spl.cde.state.co.us: Max retries exceeded with url: /artemis/goserials/ (Caused by SSLErro...), 2 runs in a row. The page is showing records saved from earlier runs; the last successful collection was 2026-12-13 (5 days ago). This turns red at four weeks. |
| Kansas (KS) | 86 | The source left out 12 of 86 saved records; they are shown from earlier runs. |
| Massachusetts (MA) | 31 | Collecting from the state source failed on this run and on the retry (Massachusetts adapter: scrape failed (ERROR: no Massachusetts executive orders were collected)), 2 runs in a row. The page is showing records saved from earlier runs; the last successful collection was 2026-12-13 (5 days ago). This turns red at four weeks. |

## Green (47)

AL, AK, AZ, AR, CA, CT, DE, FL, GA, HI, ID, IL, IN, IA, KY, LA, ME, MD, MI, MN, MS, MO, MT, NE, NV, NH, NJ, NM, NY, NC, ND, OH, OK, OR, PA, RI, SC, SD, TN, TX, UT, VT, VA, WA, WV, WI, WY

## Where the time went

Collecting from state sources took 51.6 min in all, and matching storms took 2.0 min. The 10 slowest states:

| State | Collecting | Matching storms |
|---|---:|---:|
| NJ | 9.5 min | 9 s |
| TX | 9.1 min | 2 s |
| NC | 7.2 min | 1 s |
| MO | 4.8 min | 1 s |
| CT | 3.9 min | 3 s |
| SC | 1.7 min | 2 s |
| MI | 1.7 min | 0 s |
| VT | 1.4 min | 0 s |
| LA | 1.4 min | 1 s |
| WA | 1.2 min | 1 s |

## FEMA declarations with no state declaration

209 of the 1,764 FEMA weather major disasters and emergencies in the years each state's page covers have no state declaration on that page within 21 days. A state's list is most likely incomplete where this is high.

The 10 states with the most:

| State | Since | No state declaration | FEMA declarations |
|---|---:|---:|---:|
| NH | 1990 | 22 | 52 |
| VT | 2000 | 19 | 42 |
| TN | 2000 | 19 | 53 |
| NE | 2000 | 16 | 45 |
| CT | 1971 | 15 | 37 |
| ME | 2000 | 15 | 40 |
| NY | 2000 | 13 | 57 |
| ND | 2000 | 10 | 41 |
| MA | 1970 | 8 | 42 |
| AR | 2000 | 7 | 46 |

## Every state

| State | Grade | Source this run | Failed runs in a row | Declarations | Federal | Dated | Titled | Linked | Storm matched | Notes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| AL | green | returned everything | 0 | 70 | 104 | 70 | 70 | 70 | 66 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| AK | green | returned part | 0 | 47 | 95 | 47 | 47 | 47 | 33 | The source left out 2 saved record(s); shown from earlier runs. |
| AZ | green | returned everything | 0 | 62 | 120 | 62 | 62 | 62 | 55 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| AR | green | returned everything | 0 | 61 | 89 | 61 | 61 | 61 | 57 |  |
| CA | green | returned everything | 0 | 178 | 398 | 178 | 178 | 178 | 162 | 6 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| CO | yellow | failed | 2 | 117 | 113 | 117 | 117 | 117 | 98 | 2 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| CT | green | returned everything | 0 | 23 | 43 | 23 | 23 | 23 | 20 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| DE | green | returned everything | 0 | 19 | 26 | 19 | 19 | 19 | 18 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| FL | green | returned everything | 0 | 63 | 192 | 63 | 63 | 63 | 55 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| GA | green | returned everything | 0 | 56 | 82 | 56 | 56 | 56 | 53 |  |
| HI | green | returned everything | 0 | 39 | 77 | 39 | 39 | 39 | 35 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| ID | green | returned everything | 0 | 218 | 61 | 218 | 218 | 218 | 20 | 206 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| IL | green | returned everything | 0 | 35 | 68 | 35 | 35 | 35 | 33 |  |
| IN | green | returned everything | 0 | 44 | 56 | 43 | 44 | 44 | 37 |  |
| IA | green | returned everything | 0 | 126 | 80 | 126 | 126 | 126 | 116 |  |
| KS | yellow | returned part | 0 | 86 | 98 | 86 | 86 | 86 | 81 | 2 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| KY | green | returned everything | 0 | 70 | 99 | 70 | 70 | 70 | 62 | 3 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| LA | green | returned everything | 0 | 63 | 111 | 63 | 63 | 63 | 57 |  |
| ME | green | returned everything | 0 | 38 | 71 | 38 | 38 | 38 | 37 |  |
| MD | green | returned everything | 0 | 48 | 38 | 48 | 48 | 48 | 44 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| MA | yellow | failed | 2 | 31 | 59 | 31 | 31 | 31 | 25 |  |
| MI | green | returned everything | 0 | 30 | 46 | 30 | 30 | 30 | 30 |  |
| MN | green | returned everything | 0 | 50 | 81 | 50 | 50 | 50 | 46 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| MS | green | returned everything | 0 | 64 | 99 | 64 | 64 | 64 | 63 |  |
| MO | green | returned everything | 0 | 72 | 88 | 72 | 72 | 72 | 67 | 5 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| MT | green | returned everything | 0 | 50 | 113 | 47 | 50 | 50 | 43 | 4 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| NE | green | returned everything | 0 | 52 | 88 | 52 | 52 | 52 | 45 |  |
| NV | green | returned everything | 0 | 16 | 116 | 16 | 16 | 16 | 13 |  |
| NH | green | returned everything | 0 | 20 | 64 | 20 | 20 | 20 | 17 |  |
| NJ | green | returned part | 0 | 86 | 60 | 86 | 86 | 86 | 71 | The source left out 1 saved record(s); shown from earlier runs. 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| NM | green | returned everything | 0 | 60 | 129 | 60 | 60 | 60 | 47 |  |
| NY | green | returned everything | 0 | 77 | 118 | 77 | 77 | 77 | 69 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| NC | green | returned everything | 0 | 85 | 85 | 85 | 85 | 85 | 81 |  |
| ND | green | returned everything | 0 | 66 | 76 | 66 | 66 | 66 | 41 | 8 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| OH | green | maintained by hand | 0 | 42 | 61 | 42 | 42 | 42 | 40 | Maintained by hand: no automatic source works for this state, so declarations are added from official announcements and news coverage. This run's automatic source attempt: Ohio adapter: could not fetch Ohio GovDelivery bulletin feed: 406 Client Error: Not Acceptable for url: https://content.govdelivery.com/a.... |
| OK | green | returned everything | 0 | 76 | 260 | 76 | 76 | 76 | 74 | 6 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| OR | green | returned everything | 0 | 292 | 174 | 283 | 292 | 292 | 134 | 94 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| PA | green | returned everything | 0 | 27 | 64 | 27 | 27 | 27 | 27 |  |
| RI | green | returned everything | 0 | 15 | 31 | 15 | 15 | 15 | 14 |  |
| SC | green | returned everything | 0 | 69 | 51 | 69 | 69 | 69 | 54 | 1 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| SD | green | returned everything | 0 | 87 | 99 | 87 | 87 | 87 | 72 | 8 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| TN | green | returned everything | 0 | 59 | 97 | 59 | 59 | 59 | 46 | 5 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| TX | green | returned everything | 0 | 101 | 392 | 101 | 101 | 101 | 101 | 18 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| UT | green | returned everything | 0 | 36 | 62 | 36 | 36 | 36 | 25 | 11 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| VT | green | returned everything | 0 | 12 | 62 | 12 | 12 | 12 | 12 |  |
| VA | green | returned everything | 0 | 87 | 77 | 87 | 87 | 87 | 65 | 4 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| WA | green | returned everything | 0 | 81 | 226 | 81 | 81 | 81 | 66 |  |
| WV | green | returned everything | 0 | 81 | 86 | 81 | 81 | 81 | 79 | 2 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| WI | green | returned everything | 0 | 74 | 57 | 74 | 74 | 74 | 64 | 8 drought declaration(s) are not counted in the storm match rate; NOAA's storm database logs drought only in some months. |
| WY | green | returned everything | 0 | 14 | 45 | 14 | 14 | 14 | 13 |  |

<details><summary>How grades are set</summary>

How grades are set

Red, needs attention now:
- collecting from the state source failed or produced no declarations, on this run and on the retry, and the last successful collection was 4 weeks ago or more (or no records are saved to show)
- no declarations on the page
- fewer than half the declarations have a signing date, so the rest cannot be matched to storms
- declarations fell by more than a fifth since the last run
- the page was not rebuilt on this run

Yellow, working with gaps:
- collecting failed or produced no declarations on this run and on the retry, but the page shows records saved from a successful collection less than 4 weeks ago
- collection failed or produced no declarations on another of the last 4 runs
- the source left out more than a tenth of the saved records, which are shown from earlier runs
- fewer than 10 declarations, which usually means the source only covers recent years
- more than a tenth of the declarations have no signing date, title or working link
- its storm classifier (eo_storm_join.py) differs from the shared copy in plus/
- fewer than a quarter of the dated declarations matched any storm record
- declarations fell since the last run

A fall is not counted against a state when records a reviewer excluded as not
weather events (hazard_overrides.csv) explain it; the report notes it instead.

Green: none of the above.

A state marked as maintained by hand (its automatic source does not work, so
its records are added by hand from official announcements and news coverage)
is not graded on collection; the other checks still apply.

</details>
