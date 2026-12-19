/*  2025-Feb-1:
 *  This is soccer 7 MIN count down timer.  Use WS2812b LED as 7 segments display
 *  1. Use TOUCH to reset the Timer.
 *  2. Use RELAY to trigger the sound.
 *  3. This is our very special WS2812b digit setting.
 *  
 *           A
 *       10 11 12
 *    9            13    
 * F  8            14  B 
 *    7      G     15
 *    6  22 21 20  16  
 *    5            17
 * E  4            18  C
 *    3            19
 *        2  1  0
 *           D
 */

 /* 2026-Oct-10:
  * 1. Change the loop sleep period from 250ms (1/4 second) to 100ms (1/10 second)
  * 2. Fix the last second display and alarm turn on behavior.
  * 2. Use non-block method for the beep.
  * 3. Blink the seconds during the last 20 seconds (600ms ON / 400ms OFF).
  */

 /* 2026-Dec-17:
  * 1. Waiting-for-start state displays MIN:00 (white blinking) instead of 0:00.
  * 2. Touch starts the countdown from MIN:00 (also cancels the zero popup).
  * 3. After the zero popup expires, return to the waiting state showing MIN:00.
  * 4. MIN is a variable loaded from A4..A7 jumper inputs at startup (MSB = A4, LSB = A7).
  */

  /* 2026-Dec-19:
   * 1. Clear the first digit (dig4pos) when the remaining minutes are below 10.
   *    Previously the old first digit stayed lit after the countdown passed 9:59.
   * 2. Use the narrow '1' pattern (dg[10], LED 13..19) for the minutes ones digit
   *    (dig3pos), the same as the seconds ones digit (dig1pos).
   */
 
#include <FastLED.h>

#define UINT        unsigned int
#define BUTTON_PIN  4
#define LED_PIN     7
#define RELAY_PIN   9
#define JUMPER_A4   A4   // MIN selector, MSB (bit 3)
#define JUMPER_A5   A5   // MIN selector, bit 2
#define JUMPER_A6   A6   // MIN selector, bit 1 (analog-only pin)
#define JUMPER_A7   A7   // MIN selector, LSB (bit 0, analog-only pin)
#define NUM_LEDS    94
#define BRIGHTNESS  25
#define LED_TYPE    WS2812
#define COLOR_ORDER GRB
CRGB leds[NUM_LEDS];

byte dg[11][23] = {
/*         0  1  2  3  4  5  6  7  8  9 10 11 12 13 14 15 16 17 18 19 20 21 22 */
/* 0 */  { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0 },
/* 1 */  { 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0 },
/* 2 */  { 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1 },
/* 3 */  { 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1 },
/* 4 */  { 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1 },
/* 5 */  { 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1 },
/* 6 */  { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1 },
/* 7 */  { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0 },
/* 8 */  { 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1 },
/* 9 */  { 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1 },

/* 10*/  { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0 }
};

// Timer MIN value (default 7, reloaded from the A4..A7 jumpers in setup)
UINT MIN = 7;

// A4 A5 A6 A7 jumper bits (MSB..LSB) to Timer MIN value lookup table
const UINT MIN_TABLE[16] = { 1, 2, 4, 5, 7, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60 };
 
// Loop and timing tuning
const unsigned int LOOP_DELAY_MS = 100;                   // loop delay (ms)
const unsigned int COUNT_PER_SECOND = 1000 / LOOP_DELAY_MS; // iterations per second
const unsigned int DEBOUNCE_MS = 200;                     // debounce interval for touch (ms)

// Seconds blinking during last 20 seconds: 600ms ON, 400ms OFF
const unsigned int SEC_BLINK_ON_MS = 1000;
const unsigned int SEC_BLINK_OFF_MS = 1000;
const unsigned long SEC_BLINK_PERIOD = (unsigned long)SEC_BLINK_ON_MS + (unsigned long)SEC_BLINK_OFF_MS;

UINT iMin, iSec, iCount;

// Waiting for the user to start: display MIN:00 white blinking
bool waitingForStart = true;

// Debounce state
unsigned long lastTouchChange = 0;
byte debouncedTouch = LOW;
byte lastRawTouch = LOW;

// Non-blocking beep state
bool beepActive = false;
unsigned long beepStartMillis = 0;
unsigned long beepDurationMs = 0;

// Remember the last second value for which we emitted the short per-second tick
int lastShortBeepSec = -1;

// Blink state for last-20s (state-machine to avoid aliasing)
bool secBlinkState = true;                  // true = ON, false = OFF
unsigned long secBlinkLastToggle = 0;       // last toggle time (ms)
unsigned long secBlinkCurrentDuration = SEC_BLINK_ON_MS; // current duration (ms)
bool wasInLast20 = false;                  // track entry into last-20s

struct touch { 
   byte wasPressed = LOW; 
   byte isPressed  = LOW; 
}; 
touch touch; 

// UINT digpos[ 4 ] = { 0, 23, 48, 71 };
#define dig1pos 0
#define dig2pos 23
#define dig3pos 48
#define dig4pos 71

#define dot1 46
#define dot2 47
bool bDot = 0;
UINT dotcounter = 0;

// DOT blink state
bool dotState = false;                 // true = ON, false = OFF
unsigned long dotLastToggle = 0;       // last toggle timestamp (ms)

// Idle (waiting, MIN:00) blink state (digits inverse blinking)
bool idleBlinkState = false;          // true = digits ON; false = digits OFF
unsigned long idleBlinkLastToggle = 0; // last toggle timestamp for idle blink (ms)
const unsigned long IDLE_BLINK_ON_MS = 1000; // 1 second ON
const unsigned long IDLE_BLINK_OFF_MS = 500; // 0.5 second OFF

// Idle dot blink (double rate compared to digits)
bool idleDotState = false;            // true = dots ON, false = dots OFF
unsigned long idleDotLastToggle = 0;  // last toggle time for idle dots (ms)
const unsigned long IDLE_DOT_BLINK_ON_MS = max(1U, IDLE_BLINK_ON_MS / 4);  // 4x rate
const unsigned long IDLE_DOT_BLINK_OFF_MS = max(1U, IDLE_BLINK_OFF_MS / 4); // 4x rate

#define DOT_RED    leds[dot1] = CRGB( 255, 0, 0 ); leds[dot2] = CRGB( 255, 0, 0 );
#define DOT_GREEN  leds[dot1] = CRGB( 0, 255, 0 ); leds[dot2] = CRGB( 0, 255, 0 );
#define DOT_RESET  leds[dot1] = CRGB( 0, 0, 0 ); leds[dot2] = CRGB( 0, 0, 0 );

// Popup state when timer reaches zero: show 0:00 white for a few seconds
bool zeroPopupActive = false;
unsigned long zeroPopupStartMillis = 0;
const unsigned long ZERO_POPUP_MS = 5000; // 5 seconds

// After popup, use the original blue idle mode (digits and dots blue)
bool idleUseBlueMode = false;



// Forward declaration so calls before the definition can use the default idleDigitsOn parameter
void displayTime(UINT m, UINT s, bool secBlinkOn, bool idleDigitsOn = true);

// White waiting display: show MIN:00 when digitsOn is true, blank digits when false
void displayWaitingDigits(bool digitsOn);

// Read the A4..A7 jumpers and return the selected Timer MIN value
UINT readJumpers();


void setup() {
  delay(200);

 #ifdef DBG 
  Serial.begin(115200);
 #endif
 
  pinMode(BUTTON_PIN, INPUT);
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);

  // Jumper inputs for the Timer MIN value.
  // A4/A5 support internal pull-up; external 10K pull-ups are also fitted.
  pinMode(JUMPER_A4, INPUT_PULLUP);
  pinMode(JUMPER_A5, INPUT_PULLUP);
  // A6/A7 are analog-only inputs on ATmega328P (no digital I/O or internal pull-up);
  // they rely on the external 10K pull-up and are read with analogRead().
  MIN = readJumpers();
     
  FastLED.addLeds<LED_TYPE, LED_PIN, COLOR_ORDER>(leds, NUM_LEDS).setCorrection( TypicalLEDStrip );
  FastLED.setBrightness( BRIGHTNESS );
  FastLED.clear();
  
  iMin = MIN;
  iSec = 0;
  iCount = 0;
  waitingForStart = true;

  // Initialize debounce state from current raw reading
  lastRawTouch = digitalRead(BUTTON_PIN);
  debouncedTouch = lastRawTouch;
  lastTouchChange = millis();

#ifdef DBG
  Serial.print( "Min " );
  Serial.print( iMin );
  Serial.print( ", Sec " );
  Serial.println( iSec );
#endif

  displayWaitingDigits( true );
  // Initialize DOT and idle blink timing
  dotLastToggle = millis();
  dotState = false;
  idleBlinkLastToggle = millis();
  idleBlinkState = true;
  // Initialize idle dots
  idleDotLastToggle = millis();
  idleDotState = false;

  FastLED.show();
}

void loop() {
   bool displayUpdated = false;

   /* Independent DOT and idle-digit refreshing (millis-based)
      Modes:
        - Waiting for start (MIN:00): digits blink white, dots blink red at a faster rate
        - Timer running (iMin > 0): digits green, dots blink red (500ms on/off)
        - Final minute (iMin == 0 && iSec > 0): digits red, dots blink green (500ms on/off)
   */
   {
     unsigned long now = millis();

     // Waiting (MIN:00) mode: digits and dots blink inversely
     if ( waitingForStart ) {
        // Digit blink: toggle at the configured idle digit rate
        if ( now - idleBlinkLastToggle >= (idleBlinkState ? IDLE_BLINK_ON_MS : IDLE_BLINK_OFF_MS) ) {
          // Toggle idle blink state for digits
          idleBlinkState = !idleBlinkState;
          idleBlinkLastToggle = now;

          if ( idleBlinkState ) {
            // Digits ON (white)
            displayWaitingDigits( true );
          } else {
            // Digits OFF
            displayWaitingDigits( false );
          }
          displayUpdated = true;
        }

        // Idle dots blink independently at a faster rate
        if ( now - idleDotLastToggle >= (idleDotState ? IDLE_DOT_BLINK_ON_MS : IDLE_DOT_BLINK_OFF_MS) ) {
          idleDotState = !idleDotState;
          idleDotLastToggle = now;
          displayUpdated = true;
        }

        // Ensure dots reflect current idleDotState
        if ( idleDotState ) { leds[dot1] = CRGB( 100, 0, 0 ); leds[dot2] = CRGB( 100, 0, 0 ); }
        else { leds[dot1] = CRGB( 0, 0, 0 ); leds[dot2] = CRGB( 0, 0, 0 ); }

      } else {
       // Non-idle modes: normal per-mode dot blinking and digit color handled elsewhere
       unsigned long periodOn = 500;
       unsigned long periodOff = 500;
       bool wantColorRed = true;

       if ( iMin == 0 ) {
         // final minute: digits red, dots green
         wantColorRed = false;
       } else {
         // timer running (not final minute): digits green, dots red
         wantColorRed = true;
       }

       // Toggle dot state based on durations
       if ( dotState ) {
         if ( now - dotLastToggle >= periodOn ) {
           // turn dots OFF
           DOT_RESET
           dotState = false;
           dotLastToggle = now;
           displayUpdated = true;
         }
       } else {
         if ( now - dotLastToggle >= periodOff ) {
           // turn dots ON with selected color
           if ( wantColorRed ) { DOT_RED } else { DOT_GREEN }
           dotState = true;
           dotLastToggle = now;
           displayUpdated = true;
         }
       }
     }
   }

   /* Counter for the Timer */
   if ( !waitingForStart && ( iMin || iSec ) ) { iCount++; }

   /* Start / reset the Time to MIN (debounced) */
   {
     byte raw = isTouchPressed(BUTTON_PIN) ? HIGH : LOW;
     if ( raw != lastRawTouch ) {
       lastTouchChange = millis();
       lastRawTouch = raw;
     }
     if ( (millis() - lastTouchChange) > DEBOUNCE_MS ) {
       if ( debouncedTouch != raw ) {
         debouncedTouch = raw;
         // Trigger on pressed (rising edge)
         if ( debouncedTouch == HIGH ) {
           iMin = MIN;  iSec = 0;  iCount = 0;
           waitingForStart = false;
           zeroPopupActive = false;
           wasInLast20 = false;
           lastShortBeepSec = -1;
           dotState = false;
           dotLastToggle = millis();
           DOT_RESET
           displayTime( iMin, iSec, true );
           displayUpdated = true;
         }
       }
     }
   }

   /* Every 1 second (based on LOOP_DELAY_MS), change Min and Sec */
   if ( iCount > 0 && (iCount % COUNT_PER_SECOND) == 0 ) {

     /* Counting down one second */
     if ( iSec ) {  iSec--;  } else {   iSec = 59;  iMin--; }
     
     displayTime( iMin, iSec, true );
     displayUpdated = true;

      // If entering the last-20s window (seconds 1..20), emit a short tick at the start of the second
      if ( iMin == 0 && iSec > 0 && iSec <= 20 ) {
        // Ensure the short tick is triggered only once per new second value
        if ( lastShortBeepSec != (int)iSec ) {
          // Comment out: no need since the sound from horn is fixed. 
          // startBeep(200);
          lastShortBeepSec = iSec;
        }
      } else {
        // Reset when outside last-20s so re-entering re-triggers
        lastShortBeepSec = -1;
      }
     
      if ( iMin == 0 && iSec == 0 ) {
        FastLED.show();
        displayUpdated = false; // avoid duplicate show later in this loop
#ifdef DBG      
        Serial.println( "The end of timer" );
#endif
        /* Trigger a single beep when the timer reaches zero */
        startBeep(1500); // 1.5s beep once at timer end

        /* Enter zero-popup mode: show 0:00 in white for a few seconds */
        zeroPopupActive = true;
        zeroPopupStartMillis = millis();
        // during popup, keep idleUseBlueMode false; it will be enabled after popup expires

        /* Reset Counter and MIN & SEC are zero */
        iCount = 0;
      }
  }
  // If in last 20 seconds, update the seconds blinking every loop (state-machine)
  {
    bool inLast20 = (iMin == 0 && iSec > 0 && iSec <= 20);
    if (inLast20 && !wasInLast20) {
      // Just entered last-20s window: initialize blink state
      // Start with white phase first so first second shows white, then red
      secBlinkState = false;
      secBlinkLastToggle = millis();
      secBlinkCurrentDuration = SEC_BLINK_OFF_MS;
    }
    if (inLast20) {
      unsigned long now = millis();
      if (now - secBlinkLastToggle >= secBlinkCurrentDuration) {
        secBlinkState = !secBlinkState;
        // Advance the toggle timestamp to avoid drift
        secBlinkLastToggle = now;
        secBlinkCurrentDuration = secBlinkState ? SEC_BLINK_ON_MS : SEC_BLINK_OFF_MS;
      }
      displayTime(iMin, iSec, secBlinkState);
      displayUpdated = true;
    }
    wasInLast20 = inLast20;
  }

  // Zero-popup handling: display 0:00 in white for ZERO_POPUP_MS, then revert to blue idle mode
  if ( zeroPopupActive ) {
    unsigned long now = millis();
    if ( now - zeroPopupStartMillis < ZERO_POPUP_MS ) {
      // Show 0:00 in white (1/3 brightness)
      displayDigit( dig1pos, 0, 85, 85, 85 );
      displayDigit( dig2pos, 0, 85, 85, 85 );
      displayDigit( dig3pos, 0, 85, 85, 85 );
      // dots also white and ON
      leds[dot1] = CRGB(85,85,85); leds[dot2] = CRGB(85,85,85);
      displayUpdated = true;
    } else {
      // Popup expired: return to waiting state displaying MIN:00 white blinking
      zeroPopupActive = false;
      waitingForStart = true;
      iMin = MIN;
      iSec = 0;
      iCount = 0;
      idleUseBlueMode = true;
      idleBlinkLastToggle = millis();
      idleBlinkState = true;
      idleDotLastToggle = millis();
      idleDotState = false;
      DOT_RESET
      displayWaitingDigits( true );
      displayUpdated = true;
    }
  }

  // Handle non-blocking beep (turn relay off when duration elapsed)
  if (beepActive) {
    if (millis() - beepStartMillis >= beepDurationMs) {
      digitalWrite(RELAY_PIN, LOW);
      beepActive = false;
    }
  }

  // Show display once per loop if it was updated
  if (displayUpdated) {
    FastLED.show();
  }

  /* Loop delay (tunable) */
  delay(LOOP_DELAY_MS); 
}

void displayTime( UINT m, UINT s, bool secBlinkOn, bool idleDigitsOn = true ) {
  /* If MIN and SEC are zero, just display '0' or clear it depending on idleDigitsOn */
  if ( m == 0 && s == 0 ) {
     if ( idleDigitsOn ) {
       // Show 0:00 in white (brightness components = 100)
       displayDigit( dig1pos, 0, 100, 100, 100 );
       displayDigit( dig2pos, 0, 100, 100, 100 );
       displayDigit( dig3pos, 0, 100, 100, 100 );
     } else {
       // Hide digits when idleDigitsOn is false
       resetDigit( dig1pos );
       resetDigit( dig2pos );
       resetDigit( dig3pos );
     }
     return;
  }

  /* Calculate the integer value of Min and Sec */
  UINT s10 = int( s / 10 );
  UINT s00 = s % 10;
  UINT m10 = int( m / 10 );
  UINT m00 = m % 10;

  /* Is last min ? */
  if ( m == 0 ) {
     /* display Sec in Red */
     if ( s <= 20 ) {
       // During last 20 seconds, blink the seconds digits based on secBlinkOn
       if ( secBlinkOn ) {
          // ON phase: red at ~1/3 brightness
          displayDigit( dig1pos, s00, 85, 0, 0 );
          if ( s10 ) { displayDigit( dig2pos, s10, 85, 0, 0 ); } else { resetDigit( dig2pos ); }
        } else {
          // OFF phase: white at ~1/3 brightness
          displayDigit( dig1pos, s00, 85, 85, 85 );
          if ( s10 ) { displayDigit( dig2pos, s10, 85, 85, 85 ); } else { resetDigit( dig2pos ); }
        }
     } else {
       // Not in blinking window: display seconds normally
       displayDigit( dig1pos, s00, 255, 0, 0 );
       if ( s10 ) { displayDigit( dig2pos, s10, 255, 0, 0 ); } else { resetDigit( dig2pos ); }
     }
     /* Do not display MIN */
     resetDigit( dig3pos );
     resetDigit( dig4pos );
     
  } else {
     /* display Min and Sec in Green */
     displayDigit( dig1pos, s00, 0, 255, 0 );
     displayDigit( dig2pos, s10, 0, 255, 0 );

     /* Display MIN */
     displayDigit( dig3pos, m00, 0, 255, 0 );

     /* Need to display 10's MIN. Clear the digit when m < 10. */
     if ( m10 ) { displayDigit( dig4pos, m10, 0, 255, 0 ); } else { resetDigit( dig4pos ); }
  }
}

UINT readJumpers() {
  // A jumper to GND reads LOW (bit = 1); an open jumper is pulled HIGH (bit = 0)
  UINT b3 = ( digitalRead( JUMPER_A4 ) == LOW ) ? 1 : 0;
  UINT b2 = ( digitalRead( JUMPER_A5 ) == LOW ) ? 1 : 0;

  // A6/A7 have no digital input buffer: open ~1023 (10K pull-up), grounded ~0
  UINT b1 = ( analogRead( JUMPER_A6 ) < 512 ) ? 1 : 0;
  UINT b0 = ( analogRead( JUMPER_A7 ) < 512 ) ? 1 : 0;

  return MIN_TABLE[ (b3 << 3) | (b2 << 2) | (b1 << 1) | b0 ];
}

void displayWaitingDigits( bool digitsOn ) {
  if ( !digitsOn ) {
    resetDigit( dig1pos );
    resetDigit( dig2pos );
    resetDigit( dig3pos );
    resetDigit( dig4pos );
    return;
  }

  UINT m10 = MIN / 10;
  UINT m00 = MIN % 10;

  /* Seconds digits show 00 */
  displayDigit( dig1pos, 0, 100, 100, 100 );
  displayDigit( dig2pos, 0, 100, 100, 100 );

  /* Minutes digits show MIN */
  displayDigit( dig3pos, m00, 100, 100, 100 );
  if ( m10 ) { displayDigit( dig4pos, m10, 100, 100, 100 ); } else { resetDigit( dig4pos ); }
}

void resetDigit( UINT offset ) {
  /* Reset all 7 segements to 0, 0, 0 */
  for( UINT x = 0; x <= 22; x++ ) {
     leds[offset + x ] = CRGB( 0, 0, 0 );
  }
}
  
void displayDigit( UINT offset, UINT d, UINT R, UINT G, UINT B ) {

  /* Special case for the minutes ones digit and SEC ones digit with value '1':
     use the special narrow pattern (LED 13..19) and use d as the access index */
  if ( (offset == dig3pos || offset == 0) && d == 1 ) { d = 10; }

  /* Set the 7 segments based on the defines array */
  for( UINT x = 0; x <= 22; x++ ) {
     leds[offset + x ] = ( dg[ d ][ x ] == 1 ? CRGB( R, G, B) : CRGB( 0, 0, 0) );
  }
}

// Start a non-blocking beep (relay ON for ms milliseconds)
// If a beep is already active, ignore new requests instead of restarting
void startBeep(unsigned long ms) {
  if (beepActive) return; // ignore repeated requests while active
  digitalWrite(RELAY_PIN, HIGH);
  beepStartMillis = millis();
  beepDurationMs = ms;
  beepActive = true;
}

bool isTouchPressed(int pin) 
{ 
   return digitalRead(pin) == HIGH; 
} 
