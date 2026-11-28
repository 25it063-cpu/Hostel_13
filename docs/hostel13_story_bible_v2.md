# HOSTEL 13: CHECKOUT IS NOT AN OPTION
Story bible v2, implementation-ready. Use as the single source for the Hostel 13 level JSON.

Engine notes:
- Object types: item, door, terminal, note, ghost. Lock types: item, code, question.
- **Flags only choose which text is shown. They never gate a lock.** Progress depends only on items, codes and answers.
- Text variants: conditions are all-of, the first matching row (top to bottom) wins, and the last row is the default.
- Item locks are non-consumable. Notes and terminals are read in place and can be reread any time.
- Limits: dialogue lines under 20 words, notes and terminal messages under 40 words.

---

## 1. Title, premise and tone

**Hostel 13: Checkout Is Not an Option**

You arrive at a futuristic student hostel to check in. The entrance seals behind you. The hostel's management system, H.O.M.E., has been trapped in a malfunctioning digital afterlife for thirteen years, and checkout has been offline the whole time. To leave, you need two clearances and a final identity check. The truth is stranger than the paperwork.

Tone: spooky but playful. Dry, sarcastic administrative humour on top, a real emotional core underneath. Never gory or truly scary. Look: dark rooms, cyan, electric blue, purple and violet neon, glowing terminals and door readers.

## 2. Backstory (five lines)

1. Thirteen years ago, Hostel 13 installed H.O.M.E., an experimental system meant to store student records.
2. It began preserving the residents' actual memories instead, then crashed during checkout.
3. The residents vanished from the records, but their memories stayed trapped in the hostel.
4. Resident 013, a student who became the first warden and wrote the checkout rules, filed his own checkout request.
5. His own rules say another resident must process it, so he became Warden Byte and has waited ever since.

---

## 3. Rooms

Each room is about 12x8 tiles. All return doors are always unlocked.

### ROOM 1: RECEPTION HALL (central lobby, start room)
**Mood:** Cyan neon strips, a flickering directory showing ROOM 13 in red (scenery only), a reception desk.
**Spawn:** near the south wall.

| Object | Type | Position | Secret? | Lock |
|---|---|---|---|---|
| Warden Byte | ghost | near the north wall, beside the Final Door | no | none |
| Reception Terminal | terminal | on the reception desk | no | none |
| Welcome Note | note | on the reception counter | no | none |
| Dusty ID Card | item | in the lost-and-found tray near the west wall | no | none |
| Student Notice | note | on the notice board near the south wall | **SECRET** | none |
| Archive Door | door | west wall, leads to Room 2 | no | item: Dusty ID Card |
| Maintenance Door | door | east wall, leads to Room 3 | no | question: Q1 |
| Final Door | door | north wall, leads to Room 4 | no | code: 0741 |

**Text**
- Welcome Note: "Welcome to Hostel 13. Checkout opens after all pending formalities are completed. Complaints will be ignored, filed, then ignored again."
- Reception Terminal: "HOSTEL 13 CHECKOUT SYSTEM: OFFLINE FOR 13 YEARS. Required: Archive clearance, Maintenance clearance and final identity check. Clearance numbers open the north door."
- Student Notice (secret): "LOST: one memory, last seen near the cafeteria. If found, please keep it. It was embarrassing."
- Dusty ID Card (item description): "A scuffed student ID. The photo is blurry. The name is rubbed out."

**Door messages**
- Archive Door locked: "The reader blinks red. It wants an ID card."
- Maintenance Door: shows Question 1 (see section 6).
- Final Door locked (spoken by Byte): "Already leaving? Ambitious. Two clearances. One final room. Zero shortcuts."
- Final Door wrong code: "The door buzzes rudely. Wrong code."

**Puzzle chain**
1. Read the Welcome Note and the Reception Terminal (13 years offline).
2. Talk to Byte.
3. Collect the Dusty ID Card from the west tray.
4. Enter the Archive or the Maintenance Lab in either order. The east door's question is answered from the Reception Terminal.
5. After both side rooms, return with 07 and 41 and enter **0741** on the north door.

**Exits:** west to Room 2, east to Room 3, north to Room 4 (locked until the code).

---

### ROOM 2: RECORDS ARCHIVE
**Mood:** A neon-lit digital library, purple lights, glowing storage columns.
**Entry line (first entry):** "Rows of glowing columns hum with forgotten records."

| Object | Type | Position | Secret? | Lock |
|---|---|---|---|---|
| Lobby Door | door | east wall | no | none |
| Echo | ghost | near the Memory Vault Door | no | none |
| Playback Terminal | terminal | near the west wall | no | none |
| Torn Memory Page | note | on the bookshelf in the middle | no | none |
| Memory Vault Door | door | north wall alcove | no | question: Q2 |
| Archive Clearance Slip | note | inside the vault alcove | no | behind vault |
| Resident 07's Recovered Essay | note | inside the vault alcove | no | behind vault |
| Forgotten Student Note | note | near the southwest corner | **SECRET** | none |

**Text**
- Playback Terminal: "MEMORY PLAYBACK, 62% intact: '...hid the essay where nobody studies. Not the desk. Not the shelf. Somewhere comfy, sort of...' RECORD ENDS. SADLY."
- Torn Memory Page: "Hiding-spot list. Window ledge: too sunny, paper curls. Desk: too obvious. Shelf: too tidy. Beanbag: coffee stain covers the rest."
- Archive Clearance Slip: "ARCHIVE CLEARANCE GRANTED. Resident 07 present. Essay recovered. Clearance number: 07. Please keep this number. The Final Door will ask nicely, then rudely."
- Resident 07's Recovered Essay: "Deadlines are like ghosts: scary, always near, and mostly imaginary. I started this essay thirteen years ago. Conclusion: a late essay is still an essay. Please grade kindly."
- Forgotten Student Note (secret): "Dear future resident, the food here was technically edible. Technically."

The vault stores a recovered copy of the essay once the right memory is reconstructed. The essay itself was hidden in the beanbag, which is scenery only and is not interactive.

**Puzzle chain**
1. Talk to Echo: he lost his essay.
2. Read the Playback Terminal: rules out the desk and the shelf.
3. Read the Torn Memory Page: rules out the window ledge. Beanbag remains.
4. Answer Question 2 at the vault: the beanbag. The vault opens.
5. Read the Archive Clearance Slip: clearance **07**.
6. Read the Recovered Essay, then talk to Echo for his happy ending.
7. Optionally collect the secret note. Return east.

**Exits:** east back to the Reception Hall.

---

### ROOM 3: MAINTENANCE LAB
**Mood:** A futuristic repair room, flickering cyan lights, damaged terminals, glowing electrical symbols.
**Entry line (first entry):** "Sparks fizz. Something here was definitely repaired badly."

| Object | Type | Position | Secret? | Lock |
|---|---|---|---|---|
| Lobby Door | door | west wall | no | none |
| Warden Byte (hologram) | ghost | near the central table | no | none |
| Diagnostic Terminal | terminal | near the north wall | no | none |
| Repair Ticket | note | on the workbench | no | none |
| Parts Cabinet Door | door | near the east wall | no | code: 74 |
| Spare Fuse | item | inside the Parts Cabinet | no | behind cabinet |
| Clearance Bay Door | door | north wall | no | item: Spare Fuse |
| Maintenance Clearance Slip | note | inside the Clearance Bay | no | behind bay door |
| Emergency Key | item | on a hook near the southwest corner | **SECRET** | none |

**Text**
- Diagnostic Terminal: "DIAGNOSTIC: Clearance Bay has no power. Replace the burnt fuse. A spare is stored in the Parts Cabinet. Cabinet code: see latest repair ticket. Please do not ask the terminal how it feels."
- Repair Ticket: "REPAIR TICKET, attempt 47. Parts Cabinet code: this attempt number, backwards. The system keeps asking if I'm a robot. I am a maintenance worker. Please respect my profession."
- Maintenance Clearance Slip: "MAINTENANCE CLEARANCE GRANTED. Fuse installed. Lights flickering less. Clearance number: 41. Keep this number safe. The Final Door judges everyone."
- Spare Fuse (item description): "A small glass fuse. Still warm, somehow."
- Emergency Key (item description): "A tiny brass key with no lock to match." Pickup line: "It opens nothing. Hostel keys usually do."

**Door messages**
- Parts Cabinet wrong code: "The cabinet refuses. Check the repair ticket."
- Clearance Bay locked: "No power. A fuse might help."

**Puzzle chain**
1. Read the Diagnostic Terminal: bay has no power, needs a fuse from the Parts Cabinet.
2. Read the Repair Ticket: attempt 47 backwards is **74**.
3. Enter 74 on the Parts Cabinet and collect the Spare Fuse.
4. Use the fuse on the Clearance Bay Door (the fuse is kept).
5. Read the Maintenance Clearance Slip: clearance **41**.
6. Optionally collect the Emergency Key. Return west.

**Exits:** west back to the Reception Hall.

---

### ROOM 4: FINAL CHECKOUT CHAMBER
**Mood:** Soft blue and violet lighting, old hostel memories flickering across the walls.
**Entry line (first entry):** "Old hostel memories flicker across the walls like bad reception."

| Object | Type | Position | Secret? | Lock |
|---|---|---|---|---|
| Lobby Door | door | south wall | no | none |
| Checkout Gate | door (win exit) | north wall | no | question: Q3 |
| Warden Byte | ghost | near the east wall | no | none |
| Checkout Terminal | terminal | near the west wall | no | none |
| Final Records Note | note | on a stand in the middle | no | none |
| Student Identity File | item | on a storage shelf near the northeast corner | **SECRET** | none |

**Text**
- Checkout Terminal (default): "FINAL CHECKOUT INITIALIZED. Resident record found: YOU. Request age: 13 years. Time since arrival: five minutes. Discrepancy detected. Please consult the Final Records Note."
- Checkout Terminal (after the player has read Note Version 2): "MEMORY SOURCE: RESIDENT 013. CURRENT SESSION: ARRIVAL-DAY RECONSTRUCTION. ORIGINAL REQUEST: STILL PENDING."
- Final Records Note, Version 1 (until the terminal has been read): "FINAL RECORDS: The hostel never trapped its residents. It saved them. One checkout request remains unprocessed. Read the Checkout Terminal to see whose."
- Final Records Note, Version 2 (after the terminal has been read): "FINAL RECORDS, updated: Request 1 belongs to Resident 013, now called Warden Byte, filed thirteen years ago. You are his memory of arrival day. Oldest request gets processed first."
- Student Identity File (secret item description): "Resident 013. Status: Archived. Last activity: Requested checkout."

**Door messages**
- Checkout Gate: shows Question 3.

**Puzzle chain**
1. Enter after the code 0741. Talk to Byte (awkward arrival).
2. Read Final Records Note, Version 1.
3. Read the Checkout Terminal: your record is 13 years old, but you arrived five minutes ago.
4. Reading the terminal rewrites the note. Reread it: Version 2.
5. Talk to Byte: he remembers he was Resident 013 and that you are his arrival-day memory.
6. Answer Question 3 at the Checkout Gate: Warden Byte's. The gate opens.
7. Optionally collect the secret file. Step through the gate to win.

**Exits:** south back to the lobby, north through the Checkout Gate to the win screen.

---

## 4. Item list

Required (kept after use):
- **Dusty ID Card**, Room 1. "A scuffed student ID. The photo is blurry. The name is rubbed out." Opens the Archive Door.
- **Spare Fuse**, Room 3 Parts Cabinet. "A small glass fuse. Still warm, somehow." Opens the Clearance Bay Door.

Secret collectibles (never needed to win):
- **Student Notice**, Room 1 (note).
- **Forgotten Student Note**, Room 2 (note).
- **Emergency Key**, Room 3 (item, opens nothing).
- **Student Identity File**, Room 4 (item).

Clearance numbers 07 and 41 are read from notes. They are not inventory items.

---

## 5. Ghosts

Exactly two characters. Warden Byte appears in three rooms with separate dialogue sets. Neither ghost ever chases, fights or blocks the player.

**Warden Byte:** sarcastic, exhausted hostel administrator. Loves rules and paperwork. Funny, then quietly mysterious. Secretly guilty: he wrote the rules, and he knows whose request is oldest.
**Echo (Resident 07):** gentle, forgetful, apologetic. Stuck worrying about an unfinished essay. Never hostile. Only appears in the Archive.

Each talk shows the first matching row. Lines in a row play in order.

### Warden Byte: Reception Hall
| # | Condition | Lines |
|---|---|---|
| 1 | flag `byte_met_reception` not set (first conversation) | "Welcome to Hostel 13. Your stay may be permanent. Please don't complain." / "Checkout needs two clearances. I don't make the rules. Actually, I wrote them." (sets `byte_met_reception`) |
| 2 | lock Final Door unlocked | "North door's open. Enter the final room. Try not to read too closely." |
| 3 | flags `archive_clearance_read` and `maint_clearance_read` set | "Both numbers? Incredible. Archive digits first, Maintenance digits second. Try the north door." |
| 4 | carrying Dusty ID Card | "Resident 013's card. How odd. The west door's reader should accept it." / "Archive or Lab first? Your choice. I'll pretend to care." |
| 5 | default (repeated hints) | "The ID tray near the west wall holds a dusty card. Try it on the west door." / "The east door runs a robot check. Read the Reception Terminal first." |

### Warden Byte: Maintenance Lab (hologram)
| # | Condition | Lines |
|---|---|---|
| 1 | flag `byte_met_lab` not set (first conversation) | "Maintenance Lab. Please touch nothing labelled DO NOT TOUCH. Especially the fuse slot." (sets `byte_met_lab`) |
| 2 | flag `maint_clearance_read` set | "Power restored. Lights flicker less. Someone actually completed an assigned task." |
| 3 | carrying Spare Fuse | "A spare fuse! Now find something hungry for one." |
| 4 | default (hints) | "The terminal diagnoses. The ticket confesses. Neither is helpful alone." / "The cabinet loves numbers. Backwards ones, apparently." |

### Warden Byte: Final Checkout Chamber
| # | Condition | Lines |
|---|---|---|
| 1 | lock Checkout Gate unlocked | "Well, look at that. One final checkout." / "Do me a favour. Never apply for hostel management." |
| 2 | flag `note_v2_read` set | "I remember now. I was Resident 013." / "The oldest request is mine. And you're me, on day one." / "The rules say another resident must process it. I wrote that rule too." / "Answer the gate honestly. Oldest request first. That's policy." |
| 3 | flag `byte_met_final` not set (arrival) | "Well, this is awkward." / "I was hoping you wouldn't reach this room." / "That terminal is nosy. Ask it." (sets `byte_met_final`) |
| 4 | flag `terminal_read` set | "Wait. That's not your record." / "That cannot be right. Reread the Final Records Note. It updates." |
| 5 | default | "That terminal is nosy. Ask it." |

### Echo
| # | Condition | Lines |
|---|---|---|
| 1 | flag `essay_read` set | "My essay! Two paragraphs and a coffee stain. I can finally stop worrying. Thank you." / "Tell the others I handed it in. Technically." |
| 2 | lock Memory Vault unlocked | "The beanbag! Thirteen years late, but not my worst grade." / "Stamp me present on your way out. The slip is in the vault." |
| 3 | flag `echo_met` not set (first conversation) | "Hello? Have you seen my essay? I hid it. Somewhere. It's due tonight." / "I'm Resident 07. Or the part of me that remembers being him." (sets `echo_met`) |
| 4 | default (hints) | "The Playback Terminal replays my memory. Mostly. It skips the useful bits." / "My hiding list is on the torn page. A coffee stain ate the ending." / "Work it out. The terminal rules out two spots, the page rules out one." / "The vault only opens for the right memory." |

Echo's wrong-answer line for Question 2 is in section 6.

---

## 6. Multiple-choice questions

Wrong answers can be retried at no cost. After a wrong answer, show the wrong-answer line and then the hint.

**Question 1: Maintenance Door**
"ROBOT CHECK: How long has checkout been offline?"
A) 3 years
B) 13 years
C) 30 years
D) One long weekend
Correct: **B**. Hint: "The Reception Terminal shows the offline timer." Wrong answer: "Beep. Robots guess. Try again."

**Question 2: Memory Vault Door**
"Where did Resident 07 hide his essay?"
A) Under the desk
B) In the beanbag
C) On the window ledge
D) Behind the shelf
Correct: **B**. Hint: "The terminal rules out two spots. The torn page rules out one." Wrong answer (Echo): "That doesn't feel right. My memory twitches. Try again."

**Question 3: Checkout Gate**
"Whose checkout request has waited the longest?"
A) Nobody's. It was a mistake.
B) Resident 07's
C) Warden Byte's
D) The vending machine's
Correct: **C**. Hint: "Reread the Final Records Note after using the Checkout Terminal. Oldest request wins." Wrong answer: "The gate sighs. Check the records, then try again."

---

## 7. Win text (exactly three lines)

"CHECKOUT COMPLETE. REQUEST 1: PROCESSED."
"WARDEN BYTE HAS LEFT THE BUILDING. SO HAVE YOU."
"THANK YOU FOR STAYING. PLEASE NEVER RETURN."

---

## 8. Lock dependency list

| Lock | Type | Opened by | Where it is found |
|---|---|---|---|
| Archive Door | item | Dusty ID Card | Room 1 lost-and-found tray, no lock |
| Maintenance Door | question | Q1: 13 years | Room 1 Reception Terminal |
| Memory Vault Door | question | Q2: beanbag | Room 2 Playback Terminal plus Torn Memory Page |
| Parts Cabinet Door | code | 74 | Room 3 Repair Ticket (47 backwards) |
| Clearance Bay Door | item | Spare Fuse | Room 3 Parts Cabinet |
| Final Door | code | 0741 (Archive 07, then Maintenance 41) | Room 2 and Room 3 clearance slips |
| Checkout Gate | question | Q3: Warden Byte's | Room 4 Checkout Terminal plus Final Records Note V2 |

All return doors are unlocked. Neither side room needs anything from the other.

---

## 9. Solution walkthrough

1. Start in the Reception Hall. The intro plays. Talk to Byte.
2. Read the Welcome Note and the Reception Terminal. Note: 13 years offline.
3. Take the Dusty ID Card from the west tray. Byte comments on it.
4. **Archive first:** west door (card accepted). Talk to Echo, read the Playback Terminal and the Torn Memory Page. Answer Q2: beanbag. Vault opens. Read the Archive Clearance Slip: **07**. Read the Recovered Essay. Talk to Echo. Optionally take the secret note. Walk east back to the lobby.
5. **Lab:** east door. Answer Q1: 13 years. Read the Diagnostic Terminal and the Repair Ticket. 47 backwards is 74. Enter 74 on the Parts Cabinet and take the Spare Fuse. Use it on the Clearance Bay Door. Read the Maintenance Clearance Slip: **41**. Optionally take the Emergency Key. Walk west back to the lobby.
6. Talk to Byte. Enter **0741** on the north door.
7. Final chamber: talk to Byte, read Note V1, read the Checkout Terminal, reread the note (V2), talk to Byte. Answer Q3: Warden Byte's. The gate opens. Optionally take the secret file. Step through the gate. Win.

The lab can be done before the archive. The same steps work in either order.

---

## 10. Intro, entry lines and objectives

**Intro (shown when the game starts):**
1. "You arrive at Hostel 13 to check in."
2. "The entrance seals behind you with a polite beep."
3. "A sign reads: CHECKOUT IS NOT AN OPTION. Please enjoy your stay."

Room entry lines are listed in section 3 (Rooms 2, 3 and 4, shown once on first entry).

**HUD objective** (first matching row):
| # | Condition | Objective |
|---|---|---|
| 1 | lock Checkout Gate unlocked | "Step through the Checkout Gate." |
| 2 | flag `note_v2_read` set | "Answer the Checkout Gate honestly." |
| 3 | flag `terminal_read` set | "Reread the Final Records Note." |
| 4 | lock Final Door unlocked | "Explore the Final Checkout Chamber." |
| 5 | flags `archive_clearance_read` and `maint_clearance_read` set | "Enter the north door code in the lobby." |
| 6 | flag `archive_clearance_read` set | "Get the Maintenance clearance." |
| 7 | flag `maint_clearance_read` set | "Get the Archive clearance." |
| 8 | default | "Get both clearances. Talk to the warden." |

## 11. Flag table

| Flag | Set when | Read by |
|---|---|---|
| `byte_met_reception` | first talk to Byte in Room 1 | Reception Byte |
| `byte_met_lab` | first talk to Byte hologram in Room 3 | Lab Byte |
| `byte_met_final` | first talk to Byte in Room 4 | Final Byte |
| `echo_met` | first talk to Echo | Echo |
| `archive_clearance_read` | read the Archive Clearance Slip | Reception Byte, objectives |
| `maint_clearance_read` | read the Maintenance Clearance Slip | Reception Byte, Lab Byte, objectives |
| `essay_read` | read the Recovered Essay | Echo |
| `terminal_read` | read the Checkout Terminal | Final Records Note (switches to V2), Final Byte, objectives |
| `note_v2_read` | read Final Records Note V2 | Checkout Terminal (extra message), Final Byte, objectives |

Non-flag conditions used: carrying Dusty ID Card, carrying Spare Fuse, lock unlocked (Final Door, Memory Vault, Checkout Gate).

---

## 12. Quality audit

**Check 1: story and puzzles**
- The story runs from arrival to a clear ending, and the identity reveal is built from three pieces: the terminal's contradiction, the rewritten note and Byte's changed dialogue.
- The ID card line foreshadows the twist early. Byte's reason for hoping you would not arrive is now explained.
- Echo gets a full resolution: a recovered essay, a happy line and his clearance stamp.
- Every clue points to one answer. Q1 is on the Reception Terminal. Q2 is eliminated by the terminal and the page. Q3 is answered by Note V2.
- 07 and 41 combine to 0741, and Byte states the order.

**Check 2: technical and softlock**
- Exactly 4 rooms. The lobby has exactly 3 doors. All four rooms connect.
- Either side room can be done first, and neither needs anything from the other.
- Exactly one secret per room: Room 1 note, Room 2 note, Room 3 item, Room 4 item. None is needed to win.
- Only five object types and three lock types are used, and all three lock types appear.
- Every key, code and answer is findable before its lock. Wrong answers and wrong codes can be retried. Required items are never consumed or lost.
- The final room opens only with 0741. The final gate needs only Q3.
- All text is within the word limits.

**Changes from the original canon**
1. The essay in the vault is now a recovered copy, and Echo says the vault only opens for the right memory.
2. Question 3, option A changed from "Yours" to "Nobody's. It was a mistake."
3. Canon simplified: Resident 013 was a student who became the first warden, wrote the rules and filed his own request. Another resident has to process it. This is stated in backstory line 4 and one new Byte line.
4. The Emergency Key now has a pickup joke.
5. Added an intro, three room entry lines, HUD objectives and a flag table.
6. Dialogue that depended on events (locked door, arrival) moved to door messages or ghost conversation states, so no new engine mechanic is needed beyond flags.