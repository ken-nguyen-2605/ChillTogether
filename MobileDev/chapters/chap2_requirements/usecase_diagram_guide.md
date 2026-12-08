# ChillTogether — Use Case Diagram Copy-Paste Guide (For Draw.io)

## Actor Hierarchy (UML Generalization)
- **`End User` (Parent Actor):** Connects to all **common** use cases (`Sign Up`, `Log In`, `Sync Play State`, `Add New Song to Queue`, `Chat While Playing Media`, `Change Room Type`).
- **`Room Host` (Child Actor `--|>` `End User`):** Connects only to host-specific use cases (`Search, Browse & Play Media`, `Share Invite Code`).
- **`Room Participant` (Child Actor `--|>` `End User`):** Connects only to participant-specific use cases (`Join Room via Invite Code`).

---

## Option 1: Native Editable Shapes in Draw.io (via Mermaid Import)
*In Draw.io: click **`Arrange` $\rightarrow$ `Insert` $\rightarrow$ `Advanced` $\rightarrow$ `Mermaid...`**, paste the code below, and click **Insert**.*

```mermaid
flowchart LR
    %% Primary Actors (Left)
    EndUser["👤 End User<br/>(Authenticated User)"]
    Host["👤 Room Host"]
    Participant["👤 Room Participant"]

    %% Actor Generalizations (Host & Participant inherit from End User)
    Host -->|Generalization| EndUser
    Participant -->|Generalization| EndUser

    %% System Boundary
    subgraph Boundary ["ChillTogether System Boundary"]
        direction TB
        UC01(["Sign Up<br/>(Email OTP Verification)"])
        UC02(["Log In"])
        UC02a(["Email/Password Login"])
        UC02b(["Google OAuth Login"])

        UC03(["Search, Browse & Play Media"])
        UC03a(["Auto-Create Room &<br/>Generate Invite Code"])
        UC04(["Share Invite Code"])
        UC05(["Join Room via Invite Code"])

        UC06(["Sync Play State<br/>(Play / Pause / Seek)"])
        UC07(["Add New Song to Queue"])
        UC08(["Re-order Songs in Queue"])
        UC09(["Chat While Playing Media"])

        UC10(["Change Room Type<br/>(Music <-> YouTube)"])
        UC11(["Configure Default Chat Option<br/>in YouTube Landscape"])
    end

    %% External Systems (Right)
    AuthSys["<<system>><br/>Email / OAuth<br/>Identity Provider"]
    YTAPI["<<system>><br/>YouTube API"]
    MusicAPI["<<system>><br/>Audio Streaming /<br/>Music API"]

    %% Use Case Generalization
    UC02a -->|Generalization| UC02
    UC02b -->|Generalization| UC02

    %% <<include>> Relationships
    UC03 -.->|"<<include>>"| UC03a
    UC03 -.->|"<<include>>"| UC06
    UC05 -.->|"<<include>>"| UC06

    %% <<extend>> Relationships
    UC04 -.->|"<<extend>>"| UC03a
    UC08 -.->|"<<extend>>"| UC07
    UC11 -.->|"<<extend>>"| UC09

    %% Common Use Cases -> End User
    EndUser --- UC01
    EndUser --- UC02
    EndUser --- UC06
    EndUser --- UC07
    EndUser --- UC09
    EndUser --- UC10

    %% Host-Specific Use Cases -> Room Host
    Host --- UC03
    Host --- UC04

    %% Participant-Specific Use Cases -> Room Participant
    Participant --- UC05

    %% External System Associations
    UC01 --- AuthSys
    UC02 --- AuthSys

    UC03 --- YTAPI
    UC06 --- YTAPI

    UC03 --- MusicAPI
    UC06 --- MusicAPI
    UC07 --- MusicAPI
```

---

## Option 2: Standard UML Stick-Figure Diagram in Draw.io (via PlantUML Import)
*In Draw.io: click **`Arrange` $\rightarrow$ `Insert` $\rightarrow$ `Advanced` $\rightarrow$ `PlantUML...`**, paste the code below, and click **Insert**.*

```plantuml
@startuml
left to right direction
skinparam packageStyle rectangle
skinparam shadow false
skinparam usecase {
    BackgroundColor #F8FAFC
    BorderColor #1E3A8A
    ArrowColor #334155
}
skinparam actor {
    BackgroundColor #E2E8F0
    BorderColor #0F172A
}

actor "End User" as EndUser
actor "Room Host" as Host
actor "Room Participant" as Participant

EndUser <|-- Host
EndUser <|-- Participant

rectangle "ChillTogether Application Boundary" {

    usecase "Sign Up\n(Email OTP Verification)" as UC01
    usecase "Log In" as UC02
    usecase "Email/Password Login" as UC02a
    usecase "Google OAuth Login" as UC02b

    usecase "Search, Browse & Play Media" as UC03
    usecase "Auto-Create Room &\nGenerate Invite Code" as UC03a
    usecase "Share Invite Code" as UC04
    usecase "Join Room via Invite Code" as UC05

    usecase "Sync Play State\n(Play / Pause / Seek)" as UC06
    usecase "Add New Song to Queue" as UC07
    usecase "Re-order Songs in Queue" as UC08
    usecase "Chat While Playing Media" as UC09

    usecase "Change Room Type\n(Music <-> YouTube)" as UC10
    usecase "Configure Default Chat Option\nin YouTube Landscape" as UC11
}

actor "Email / OAuth\nIdentity Provider" as AuthSys <<system>>
actor "YouTube API" as YTAPI <<system>>
actor "Audio Streaming /\nMusic API" as MusicAPI <<system>>

UC02 <|-- UC02a
UC02 <|-- UC02b

UC03 ..> UC03a : <<include>>
UC03 ..> UC06 : <<include>>
UC05 ..> UC06 : <<include>>

UC04 .up.> UC03a : <<extend>>
UC08 .up.> UC07 : <<extend>>
UC11 .up.> UC09 : <<extend>>

' Common Use Cases
EndUser --> UC01
EndUser --> UC02
EndUser --> UC06
EndUser --> UC07
EndUser --> UC09
EndUser --> UC10

' Host-Specific Use Cases
Host --> UC03
Host --> UC04

' Participant-Specific Use Cases
Participant --> UC05

' External Systems
UC01 --> AuthSys
UC02 --> AuthSys

UC03 --> YTAPI
UC06 --> YTAPI

UC03 --> MusicAPI
UC06 --> MusicAPI
UC07 --> MusicAPI

@enduml
```
