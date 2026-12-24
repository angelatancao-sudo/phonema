# Phonema

A dysarthric speech interpretation app.

## How it works

Phonema has three core steps: record your phrases, say what you mean, and select the right choice.

<img width="600" alt="In-app instructions showing the three steps and keyboard shortcuts" src="https://github.com/user-attachments/assets/5f57e879-9aed-469a-b4b8-e5e6f07a6eda" />

### 1. Set up a profile

Phonema does not require a password. Enter a profile name, select the voice type closest to yours, and choose whether to record each phrase once or three times. You can also add phrases you use often.

<img width="600" alt="Screen for choosing a profile name" src="https://github.com/user-attachments/assets/0be26b86-f8bb-4b6d-ad8b-f206b9c3d3ea" />

<img width="600" alt="Profile setup with voice type, recording count and custom phrases" src="https://github.com/user-attachments/assets/b79fa9c7-cb25-4eba-b75e-d47bce8a0ba8" />

### 2. Record your phrases

Phonema offers 6 preset phrases, plus any you add. You can hear each phrase before recording it, and finish at any time to use what you've recorded so far.

<img width="600" alt="Recording screen with a phrase to say" src="https://github.com/user-attachments/assets/20fcc2a6-4856-4444-a1b5-12d4f445497b" />

### 3. Say a phrase

Press the large **Start recording** button and say one of your phrases.

<img width="512" height="233" alt="Home Page" src="https://github.com/user-attachments/assets/b51fb1b7-f6ea-4239-8a6f-02f71ed9ecdd" />

### 4. Choose what you meant

Phonema shows its top three matches from your phrases. Tap the correct one to have it spoken aloud or displayed, or record again.

<img width="600" alt="Three suggested phrases, with the most likely one marked" src="https://github.com/user-attachments/assets/9db1dc10-2ae7-4e24-b8f2-8d670a04c5b8" />

## Customize your experience

Change the display colors, speaking voice and speed, and use keyboard shortcuts. You can also ignore accidental double taps, which helps users who experience spasms.

<img width="600" alt="Settings for colors, controls and speaking voice" src="https://github.com/user-attachments/assets/61a8830a-f2b0-4062-8748-2488cd21c90a" />

## Avoiding mistakes

Phonema asks for confirmation before you switch profiles or restart your voice profile.

<img width="450" alt="Confirmation message before switching profiles" src="https://github.com/user-attachments/assets/c30d4fbf-9463-4ab4-a76a-a6c2d451fdd3" />

<img width="450" alt="Warning message about recording" src="https://github.com/user-attachments/assets/8d23045c-eb63-4268-85ec-14d92097a1a0" />

## Model

We fine-tuned a separate wav2vec2 model for each female TORGO speaker (F01, F03 and F04). We tested each model on the other speakers using a new classifier, and chose the F03 model because it performed best.

We did the same with the male speakers (M01–M05) and chose the M02 model.

## Built with

- React (front end)
- FastAPI (backend)
- wav2vec2, trained on the TORGO dataset
