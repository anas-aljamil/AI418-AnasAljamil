# Real-phone checklist

The cloud sandbox has no phone or emulator, so these checks cannot run there (see [plan.md, "Checks that need a real phone"](plan.md#checks-that-need-a-real-phone)). They stay marked **needs a real phone** until someone runs them on a device and records the result here.

**Setup:** [run-on-phone.md](run-on-phone.md), Sections 1-3. Start MySQL, the backend and `npx expo start`, then open the app in Expo Go. The styleguide (P3b checks) is reached from **Profile → Styleguide (development only)** after signing in as a student.

**Record each result as:**
- ✅ passed;
- ❌ failed, with what you saw;
- the phone model and OS version.

Run on at least one Android phone and one iPhone if you can.

## P3b: foundations and /styleguide

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 1 | Opens in Expo Go | Scan the QR code from `npx expo start` | The splash shows a blue door on a light background (dark background in dark mode), then the styleguide in IBM Plex. No flash of a system font or a white screen in dark mode | needs a real phone | needs a real phone |
| 2 | Backend reachable over Wi-Fi | Look at the **Server connection** card at the top | A green check, **Reachable**, and an address like `http://192.168.x.x:8000/api/v1`. If you see **Not reachable**, follow run-on-phone.md Section 4 | needs a real phone | needs a real phone |
| 3 | RTL switch with reload | On first launch with the phone in Arabic, sign-in should be right-to-left. Tap **English** in the top corner of sign-in (or in Profile, Language): a short restart, then left-to-right. Tap **العربية**: restart, right-to-left again. Then close Expo Go fully and reopen | The direction always matches the language, including after the cold restart. The doors open towards the reading direction (hinge on the start side) | needs a real phone | needs a real phone |
| 4 | Haptics | In **Doors**, tap each status chip. Then tap **Show the toast** | A light tap on each status change; a "success" pattern with the toast. Nothing if the system has haptics off | needs a real phone | needs a real phone |
| 5 | Screen reader | Turn on TalkBack (Android) or VoiceOver (iOS) and swipe through the page | Every element is read with its name and role:<br>- headings read as headings;<br>- the large door reads "Status: In office";<br>- chips read as selected or not selected;<br>- each input reads its label and helper;<br>- the toast is announced when shown | needs a real phone | needs a real phone |
| 6 | Bottom sheet with a screen reader | With the screen reader on, tap **Open the sheet** and swipe | Focus stays inside the sheet (iOS: `accessibilityViewIsModal`); the dialog's title is read; **Close** is reachable | needs a real phone | needs a real phone |
| 7 | Android back closes the sheet | Open the sheet and press back (button or gesture) | The sheet closes; a second back leaves the app | needs a real phone | n/a |
| 8 | Font size 200% | Android: *Settings → Display → Font size* at maximum (and *Display size* default). iOS: *Settings → Accessibility → Display & Text Size → Larger Text* at the largest standard size. Reopen the app | Text grows (capped at 200%), nothing is cut off or overlapping, and rows wrap names instead of truncating them to a few letters | needs a real phone | needs a real phone |
| 9 | Keyboard over inputs | Scroll so **Note for students** is near the bottom of the screen and tap it | The field moves above the keyboard and stays visible while typing; tapping a chip while the keyboard is up works on the first tap | needs a real phone | needs a real phone |
| 10 | Safe areas | Look at the top and bottom of the page and the open sheet, on a phone with a notch or punch-hole and a home indicator or gesture bar | Nothing under the status bar, notch or home indicator; the sheet's buttons sit above the gesture bar | needs a real phone | needs a real phone |
| 11 | Reduce motion | Android: *Settings → Accessibility → Remove animations*. iOS: *Settings → Accessibility → Motion → Reduce Motion*. Reopen the app; tap door statuses; open the sheet; press buttons | Door changes are instant, the sheet appears without sliding, buttons don't scale, skeletons don't pulse | needs a real phone | needs a real phone |
| 12 | Dark mode follows the system | Set the theme to **System**, then switch the phone between light and dark | The app follows straight away. **Light** and **Dark** override the system and survive an app restart. The area behind the app (seen briefly on rotation or when swiping back) matches the theme | needs a real phone | needs a real phone |
| 13 | Smoothness (indicative) | Scroll the whole styleguide quickly; tap through the door statuses | Scrolling stays smooth, and the door animation doesn't stutter. Expo Go runs a development build, so this is indicative only; the real numbers (cold start under 2 s, 60 fps) need a release build (plan.md) | needs a real phone | needs a real phone |

## P3c: language, sign-in, student home

Start from a fresh install of the app's data: in Expo Go, long-press the project and clear its data, or delete and re-add it. Sign in with `s.almutairi@university.example` / `Mawjood-Demo-2026`. Run the API without `DEMO_NOW` to see real-time statuses, or with it for the same statuses as the screenshots.

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 14 | Sign-in first | Open the app for the first time with the phone in Arabic, then again (after clearing data) in English | Sign-in comes first, in the phone's language, with the other language as a button in the top corner | needs a real phone | needs a real phone |
| 15 | Direction after the choice | On sign-in tap the language button in the top corner | One short restart, then sign-in in the chosen direction | needs a real phone | needs a real phone |
| 16 | Keyboard on sign-in | Tap the email field, type, press the return key; on the password field press return | The fields stay above the keyboard; return moves to the password, then signs in; the email keyboard has @ | needs a real phone | needs a real phone |
| 17 | Password managers | Tap the email field | iOS offers saved passwords (username/password content types); Android autofill offers saved accounts | needs a real phone | needs a real phone |
| 18 | Stay signed in (secure storage) | Sign in, close Expo Go fully, reopen | Home opens straight away, signed in, without the sign-in screen | needs a real phone | needs a real phone |
| 19 | "Is Dr. X in?" in 3 s | With the app closed, start a stopwatch, open it | The pinned professors' doors and statuses are readable within 3 seconds, with no taps | needs a real phone | needs a real phone |
| 20 | Offline | On Home, turn on airplane mode, wait 30 s | The statuses stay, a notice says "You're offline. These statuses are from HH:MM."; turning the connection back on removes it at the next poll | needs a real phone | needs a real phone |
| 21 | Offline cold start | In airplane mode, close and reopen the app | Home opens signed in with the last known statuses and the offline notice; never a blank screen | needs a real phone | needs a real phone |
| 22 | Live status with a screen reader | Turn on TalkBack/VoiceOver on Home; on a computer, set a pinned professor's status in http://localhost:8000/docs (sign in as `n.alharbi@university.example`, `POST /api/v1/me/status`) | Within about 20 s the door changes and the reader says, for example, "Dr. Noura Al-Harbi is now In office" | needs a real phone | needs a real phone |
| 23 | Pin from search | Type part of a name (Arabic or English) in the search field, tap the pin beside a result | A toast confirms; clearing the search shows the professor under **My professors** | needs a real phone | needs a real phone |
| 24 | Arabic alignment | In Arabic, look at the status text at the end of each row and at text typed into the search field | Status text hugs the left edge of the row; typed Arabic starts at the right | needs a real phone | needs a real phone |
| 25 | Tab bar | Look at the tab bar with the largest system text size | Labels are readable and not cut off; the bar sits above the home indicator or navigation bar | needs a real phone | needs a real phone |
| 26 | Sign out | Profile → Sign out, then close and reopen the app | Sign-in screen; reopening does not sign you back in | needs a real phone | needs a real phone |

## P4: search, profile, booking, appointments, professor and admin screens

Sign in as the account named in each check (password `Mawjood-Demo-2026`). `l.alshehri@university.example` can book Dr. Noura; `s.almutairi@university.example` already has the maximum of 2 bookings with her.

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 27 | Profile in 1 tap | As Lama, tap Dr. Noura on Home | Her profile opens: door, name, rank, office, status, today's timeline | needs a real phone | needs a real phone |
| 28 | Back | On the profile, use the back arrow, then the Android back gesture or button | Both return to Home; the arrow points toward the start edge (right in Arabic) | needs a real phone | needs a real phone |
| 29 | Booking in 4 steps | Book, pick a day, pick a time, tap "Book HH:MM" | The door opens with a check, "Booked with ...", and a success vibration | needs a real phone | needs a real phone |
| 30 | Unavailable times | In the booking sheet, tap a greyed-out time; with TalkBack/VoiceOver, swipe over it | It says why (taken or passed); the reader says "HH:MM, unavailable" | needs a real phone | needs a real phone |
| 31 | Booking sheet and keyboard | Type in "Note for the professor" | The field stays above the keyboard; the sheet scrolls; Android back closes the keyboard first, then the sheet | needs a real phone | needs a real phone |
| 32 | Booking limit | As Saad, try to book Dr. Noura | The limit message appears and the chosen day, time and topic stay selected | needs a real phone | needs a real phone |
| 33 | Cancel | Appointments, Cancel appointment, then Cancel appointment again in the sheet | The appointment shows Cancelled; "Keep it" closes without cancelling | needs a real phone | needs a real phone |
| 34 | Search filters | Search tab: tap In office, then a department | Results match; "Clear search and filters" resets everything | needs a real phone | needs a real phone |
| 35 | One-tap status | As `k.alotaibi@university.example`, tap Busy; on another phone, Saad has Dr. Khalid's profile open | A light vibration; the tile is selected at once; Saad's screen shows Busy within about 20 s, and a screen reader announces it on Home | needs a real phone | needs a real phone |
| 36 | Presets and note | Tap "Back in 15 min"; type a note and Save note | The status shows Away until the return time; students see the note on the profile | needs a real phone | needs a real phone |
| 37 | Requests | As Dr. Noura after #29, open Requests, tap Approve | A toast confirms; Lama's Appointments shows Approved within about 20 s | needs a real phone | needs a real phone |
| 38 | Schedule editor | Schedule, Add a block, enter 15:00 and 16:00 on Thursday, Save; open it again and Delete | The block appears and disappears; a wrong time such as 15:10 shows an error next to the field | needs a real phone | needs a real phone |
| 39 | Admin forms | As `admin@university.example`, add a department with an invalid code, then a valid one; delete it | Errors show next to the fields and above Save; delete asks first | needs a real phone | needs a real phone |
| 40 | Five tabs at 200% text | With the largest text size, look at the admin tab bar | All five labels readable, none clipped | needs a real phone | needs a real phone |

## P5: chat, notifications, settings

Use two phones (or one phone and the web build): `s.almutairi@university.example` (student) and `n.alharbi@university.example` (Dr. Noura); `y.alghamdi@university.example` has no booking with Mr. Faisal.

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 41 | Composer and keyboard | As Saad, Messages, Dr. Noura, tap the message field and type three lines | The field and Send stay above the keyboard; the newest message stays visible; Android back closes the keyboard first | needs a real phone | needs a real phone |
| 42 | Bubbles in both directions | Read the thread in Arabic, then in English | Your bubbles at the end edge (left in Arabic, right in English), theirs at the start edge; the back arrow points toward the start edge | needs a real phone | needs a real phone |
| 43 | Send and receipt | Send a message; on Dr. Noura's phone open the conversation | Saad sees "Sent" at once and "Read" within about 15 s | needs a real phone | needs a real phone |
| 44 | Failed send | Turn on airplane mode and send | The message stays, "Not sent. Tap to try again."; tap it after reconnecting and it sends | needs a real phone | needs a real phone |
| 45 | Quick reply | As Dr. Noura, tap "Come now" | It sends in one tap; Saad sees it within about 15 s | needs a real phone | needs a real phone |
| 46 | Badges | After #43 (before reading), look at Dr. Noura's tab bar and bell; turn on TalkBack/VoiceOver and move to the Messages tab | A number on Messages and on the bell; the reader says "Messages, 1 unread" and "Notifications, 2 new" | needs a real phone | needs a real phone |
| 47 | Notifications | Tap the bell, then the new message row | Today / Earlier groups; the row opens the conversation; "Mark all as read" clears the New marks | needs a real phone | needs a real phone |
| 48 | Chat not allowed | As Yousef, open Mr. Faisal's profile and tap Message | A message explains that a booking is needed first; no conversation opens | needs a real phone | needs a real phone |
| 49 | Text size | Profile, Text size: Big; then also set the phone's largest text size; then Small | Every screen grows; nothing is clipped; the five tab labels stay on one line (they shrink rather than overlap) | needs a real phone | needs a real phone |
| 50 | Notification preferences | Turn off Messages; send Saad a message from Dr. Noura | The bell does not count it and the list says some are hidden; the Messages tab still shows it | needs a real phone | needs a real phone |

## After P6: sign-up

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 51 | Student sign-up | Sign-in screen, "Create an account", fill in with your `<university number>@upm.edu.sa` address, choose a department in the menu, Create account | "University number: ..." appears under the email; Home opens at once, greeting the new name | needs a real phone | needs a real phone |
| 52 | Form and keyboard | Move through the fields with the keyboard open; turn on TalkBack/VoiceOver | No field is hidden by the keyboard; every field and chip is read with its label; errors are read when they appear | needs a real phone | needs a real phone |
| 53 | Professor request | Choose Professor, fill in, Send request; try to sign in; then, as `admin@university.example`, open Professors, set the account active; sign in again | "Request sent"; sign-in says the account is not active yet; after activation the professor lands on My status | needs a real phone | needs a real phone |

## After P6: clock, department menu

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 54 | 12-hour clock | Look at a professor's profile, the booking times and your appointments, in Arabic and in English | Times read like 9:30 AM / 9:30 ص, never 13:00 | needs a real phone | needs a real phone |
| 55 | Schedule time picker | As a professor, Schedule, Add a block; set the end to 1:30 PM in three taps (PM, 1, :30); save | The sheet scrolls; the chosen time shows above the chips; the block appears as 10:00 AM–1:30 PM | needs a real phone | needs a real phone |
| 56 | Department menu | Sign-up, admin Professors (Add) and Search: open the department field | A sheet with the three colleges as headings; choosing a department closes it and shows the choice; TalkBack/VoiceOver reads "Department, Software Engineering" | needs a real phone | needs a real phone |

## Free booking, moving earlier, timeline (2026-10-06)

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 57 | Free start and length | As a student, book Dr. Noura on Sunday: read the "Free:" line, choose 10 AM, then :05, then 20 min, then press + twice; book | Starts every 5 minutes; the length line reads "30 min, until 10:35 AM"; + is disabled at the longest free length; the appointment card shows "Until 10:35 AM, 30 min"; TalkBack/VoiceOver read the minute chips as full times | needs a real phone | needs a real phone |
| 58 | Time freed before yours | Book 10:00 for 30 min as Lama (right before Saad's 10:30), cancel it; sign in as Saad and open the bell | "The appointment before yours ... was cancelled. Move yours earlier?"; tapping it opens Move earlier; "Move to 10:00 AM" moves it in one tap and it stays Approved; Dr. Noura's bell says it moved | needs a real phone | needs a real phone |
| 59 | Today timeline | As Dr. Noura, My status; and a student on her profile; in Arabic and English, at 200% text | One row per block with times, door and name; the current one outlined with "Now, until ..."; finished ones dimmed; "Not in office" between blocks; right to left in Arabic; each row read as one sentence | needs a real phone | needs a real phone |
| 60 | Text sizes | Profile, Text size: Small, Medium, Big | Small is slightly smaller and still readable; Medium is the phone's size; Big is larger; the choice stays after closing Expo Go | needs a real phone | needs a real phone |

## Admin area (2026-10-06)

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 61 | Admin overview and activation | Sign up as a professor; sign in as admin; on Overview tap Activate; tap each number tile | The request is listed under "Waiting for activation" with the student account that is switched off; Activate shows "... can sign in now" and the row leaves; tiles open Professors, Students and Campus (Departments or Offices); TalkBack/VoiceOver read each tile as one sentence | needs a real phone | needs a real phone |
| 62 | Admin lists and forms | Campus (switch to Offices and back), Professors (filter Not active, open a professor, Edit details), Students (Add); in Arabic and English | Departments under college headings with counts; quick view shows the live status door; the form has Account, Academic and Status parts, the office menu, the Active switch and Delete at the bottom; nothing is cut off at 200% text | needs a real phone | needs a real phone |

## Redesign "The corridor" (2026-11-16)

| # | Check | Steps | Expected | Android | iOS |
|---|---|---|---|---|---|
| 63 | Status bar over the band | Light theme. Open sign-in, student Home, a professor profile, My status, admin Overview; then Search or Appointments | Over the navy band the clock and battery icons are light and readable; on the other screens they are dark again | needs a real phone | needs a real phone |
| 64 | The corridor | As a student with three or more pinned professors, open Home; swipe the row of doors; tap a door | Tall doors stand on one floor line; a professor in the office has a lit door with light on the floor; the row scrolls sideways; a door opens the profile | needs a real phone | needs a real phone |
| 65 | Tall door motion | As Dr. Noura on My status, tap In office, then Away; also with Reduce Motion on | The tall door opens and closes in about a third of a second; with Reduce Motion it changes at once | needs a real phone | needs a real phone |
| 66 | Tickets at the largest text | Set the phone's largest text size; open Home (next appointment), Appointments and, as a professor, Requests | The time is on top of each ticket, whole, with the rest under a dashed line; nothing is cut or overlaps | needs a real phone | needs a real phone |
| 67 | Corridor and rows at the largest text | Largest text size; student Home and Search, in Arabic and English | Names and statuses under the doors are whole; each row shows its whole status sentence | needs a real phone | needs a real phone |
| 68 | My status at the largest text | Largest text size; as a professor open My status in Arabic | The four tiles show their whole labels; the current one has an outline and a check in its corner; one tap still changes the status | needs a real phone | needs a real phone |
| 69 | Sign-in frame | Sign out; look at sign-in and Create an account; rotate nothing; open the keyboard on the password field | The band with the lit door is on top; the field being typed in stays above the keyboard; the language button works | needs a real phone | needs a real phone |
| 70 | Screen readers on the new parts | TalkBack and VoiceOver: student Home, a profile, My status, Requests | A corridor door reads the name and status as one item; the day ribbon reads as one sentence; a ticket reads time, day, name and state in order; the status tiles read as radio buttons | needs a real phone | needs a real phone |
| 71 | Booking time wheels (2026-11-18) | Book with Dr. Noura in the browser on a phone and in Expo Go; flick the minute wheel, then the hour wheel; stop on a booked time | Each wheel settles on one row inside the band; it never rests on a booked time (it moves to the nearest free one); the summary under the wheels follows | needs a real phone | needs a real phone |
| 72 | Wheels with a screen reader | TalkBack and VoiceOver on the booking sheet | Each wheel is read as a group (Hour, Minutes); each row as "10:15 AM, booked" or "10:20 AM"; double-tap chooses it | needs a real phone | needs a real phone |
| 73 | Profile photo from the phone | In the phone's browser: Profile, Edit profile, Add a photo; take one with the camera, then pick one from the library | The photo appears round at once on Profile and, for a professor, on their profile band; a sideways phone photo is not stretched | needs a real phone | needs a real phone |
| 74 | Suggest another time and answer it | As Dr. Noura, Requests, Suggest another time on an approved request; as the student, open the bell, then Appointments | The student's ticket shows the suggestion with Accept and Keep my time; Accept moves the ticket; the professor's bell says so | needs a real phone | needs a real phone |
| 75 | Forgotten password email | With SMTP set in .env: sign-in, Forgot password?, a real university address; open the email on the phone | The email arrives in the account's language; its link opens Set a new password in the phone's browser; after saving, the old password no longer works | needs a real phone | needs a real phone |
| 76 | Ask about a professor in Expo Go | As Saad on Home, tap Ask about a professor; tap the keyboard's microphone and say "Is Dr. Huda in?", then Ask; repeat in Arabic | The keyboard opens at once and the sheet stays above it; the answer shows the door, the status, What next? with Pin first; Pin adds her to the corridor | needs a real phone | needs a real phone |

## Later phases (added when the feature exists)

- **P6:** a final pass of everything above. Record each result in the Android and iOS columns ("pass", or what went wrong). Until then every row stays "needs a real phone". The automated evidence for each area is listed in [test-plan.md](test-plan.md).
