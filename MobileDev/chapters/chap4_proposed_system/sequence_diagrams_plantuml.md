# ChillTogether — Chapter 4 PlantUML Sequence Diagrams Guide

This guide provides the copy-pasteable **PlantUML** code for the 3 core architectural sequence flows modeled in [chap4_proposed_system.tex](file:///d:/HCMUT/HK261/Mobile/MobileDev/chapters/chap4_proposed_system/chap4_proposed_system.tex) and aligned with the Use Case Specifications (`UC-03` – `UC-12`) in [chap2_background.tex](file:///d:/HCMUT/HK261/Mobile/MobileDev/chapters/chap2_background/chap2_background.tex).

*In Draw.io / PlantUML: paste any block below to export the PNG.*

---

## 1. Flow 1: Unified Search, Auto-Create Room, Share & Join (`UC-03` – `UC-06`)

```plantuml
@startuml
skinparam sequenceMessageAlign center
skinparam responseMessageBelowArrow true
skinparam shadowing false

actor "Room Host\n(React Native)" as Host
actor "Room Participant\n(React Native)" as Part
participant "Node.js Backend\n(Express + Socket.IO)" as Server
database "PostgreSQL" as DB
participant "Music & YouTube APIs\n(External)" as MediaAPI

activate Host
Host -> Server : 1. Search media by keyword
activate Server
Server -> MediaAPI : 2. Query Song & YouTube catalogs
activate MediaAPI
MediaAPI --> Server : 3. Return matched Songs & YouTube videos
deactivate MediaAPI
Server --> Host : 4. Return Top Result Hero & media carousels
deactivate Server

Host -> Server : 5. Select media to play & request room creation
activate Server
Server -> DB : 6. Create room session & 6-character invite code
activate DB
DB --> Server : 7. Confirm room persisted
deactivate DB
Server --> Host : 8. Return created room & invite code
deactivate Server

Host -> Server : 9. [WSS] Connect to room channel
activate Server
deactivate Server
Host -> MediaAPI : 10. Stream selected Song or YouTube video
activate MediaAPI
MediaAPI --> Host : 11. Media stream playing
deactivate MediaAPI

Host -> Part : 12. Share 6-character invite code
activate Part
Part -> Server : 13. Submit invite code to join room
activate Server
Server -> DB : 14. Fetch active room state, timestamp & queue
activate DB
DB --> Server : 15. Return authoritative room snapshot
deactivate DB
Server --> Part : 16. Return room snapshot & current playback position
deactivate Server

Part -> Server : 17. [WSS] Subscribe to room channel
activate Server
Server --> Host : 18. [WSS] Notify new participant joined
deactivate Server

Part -> MediaAPI : 19. Load media & seek to synced timestamp
activate MediaAPI
MediaAPI --> Part : 20. Synchronized stream playing
deactivate MediaAPI
deactivate Part
deactivate Host
@enduml
```

---

## 2. Flow 2: Synchronized Playback State & Collaborative Song Queue (`UC-07` – `UC-09`)

```plantuml
@startuml
skinparam sequenceMessageAlign center
skinparam responseMessageBelowArrow true
skinparam shadowing false

actor "End User\n(React Native)" as User
participant "Node.js Backend\n(Express + Socket.IO)" as Server
database "PostgreSQL" as DB
participant "Other Room Members\n(React Native)" as Peers

activate User
activate Peers
User -> Server : 1. [WSS] Send playback action (Play / Pause / Seek)
activate Server
Server -> DB : 2. Update room playback state & timestamp
activate DB
DB --> Server : 3. Confirm state updated
deactivate DB
Server --> Peers : 4. [WSS] Broadcast updated playback state
Server --> User : 5. [WSS] Acknowledge state sync
deactivate Server
Peers -> Peers : 6. Align local player to synced timestamp
activate Peers
deactivate Peers

User -> Server : 7. [WSS] Add selected song to room queue
activate Server
Server -> DB : 8. Append song to room queue
activate DB
DB --> Server : 9. Return updated queue order
deactivate DB
Server --> Peers : 10. [WSS] Broadcast updated song queue
Server --> User : 11. [WSS] Acknowledge song added
deactivate Server
Peers -> Peers : 12. Render newly added song in queue
activate Peers
deactivate Peers

User -> Server : 13. [WSS] Reorder song position in queue
activate Server
Server -> DB : 14. Update song queue positions transactionally
activate DB
DB --> Server : 15. Confirm new queue order
deactivate DB
Server --> Peers : 16. [WSS] Broadcast reordered song queue
Server --> User : 17. [WSS] Acknowledge queue reordered
deactivate Server
Peers -> Peers : 18. Update local song queue order
activate Peers
deactivate Peers
deactivate Peers
deactivate User
@enduml
```

---

## 3. Flow 3: Live Chat, YouTube Landscape Chat Option & Room Mode Switch (`UC-10` – `UC-12`)

```plantuml
@startuml
skinparam sequenceMessageAlign center
skinparam responseMessageBelowArrow true
skinparam shadowing false

actor "End User" as User
participant "React Native UI &\nOrientation Controller" as App
database "Local SQLite\n(Prefs & Cache)" as SQLite
participant "Node.js Backend\n(Express + Socket.IO)" as Server
database "PostgreSQL" as DB

activate User
User -> App : 1. Tap Chat while watching YouTube in landscape
activate App
App -> SQLite : 2. Read default YouTube landscape chat preference
activate SQLite
SQLite --> App : 3. Return configured chat option
deactivate SQLite
alt Option A: Landscape Chat Overlay Hides Video
    App --> User : 4a. Keep landscape & display chat overlay hiding video
else Option B: Auto-Rotate to Portrait Split-View
    App -> App : 4b. Rotate screen to portrait & open keyboard
    App --> User : 4c. Show small top YouTube player with chat below
end
deactivate App

User -> App : 5. Submit chat message
activate App
App -> SQLite : 6. Cache pending outbound message locally
activate SQLite
SQLite --> App : 7. Confirm message cached
deactivate SQLite
App -> Server : 8. [WSS] Send chat message to room
activate Server
Server -> DB : 9. Persist chat message
activate DB
DB --> Server : 10. Confirm message saved
deactivate DB
Server --> App : 11. [WSS] Broadcast new chat message to room
deactivate Server
App -> SQLite : 12. Mark local message status as sent
activate SQLite
SQLite --> App : 13. Confirm local status updated
deactivate SQLite
App --> User : 14. Render delivered message in chat list
deactivate App

User -> App : 15. Switch room mode (Music <-> YouTube)
activate App
App -> Server : 16. [WSS] Request room mode switch
activate Server
Server -> DB : 17. Update room mode & clear previous media/song queue
activate DB
DB --> Server : 18. Confirm mode switch committed
deactivate DB
Server --> App : 19. [WSS] Broadcast new room mode & cleared media space
deactivate Server
App --> User : 20. Transition player layout while keeping chat & members
deactivate App
deactivate User
@enduml
```
