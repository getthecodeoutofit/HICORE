#include <Arduino.h>
#include <SPI.h>
#include <mcp2515.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include "../spec.h"
MCP2515 can(10);
OneWire wire(4);
DallasTemperature temp(&wire);
volatile uint16_t pulses;
void pulse(){pulses++;}
uint32_t gate,last,tempStart;
uint16_t flow;
uint8_t seq;
int16_t ticks;
bool ready;
void sendFrame(uint16_t id,uint16_t a,uint16_t b,uint16_t c,uint16_t d){
 can_frame f={};
 f.can_id=id;f.can_dlc=8;
 uint16_t words[]={a,b,c,d};
 memcpy(f.data,words,8);
 if(can.sendMessage(&f)!=MCP2515::ERROR_OK)Serial.println(F("CAN TX fault"));
 delayMicroseconds(350);
}
void setup(){
 Serial.begin(115200);pinMode(3,INPUT_PULLUP);attachInterrupt(digitalPinToInterrupt(3),pulse,RISING);
 pinMode(5,OUTPUT);pinMode(6,INPUT);temp.begin();temp.setResolution(12);temp.setWaitForConversion(false);temp.requestTemperatures();
 can.reset();can.setBitrate(CAN_500KBPS,MCP_16MHZ);can.setNormalMode();gate=last=tempStart=millis();
}
void loop(){
 uint32_t now=millis();
 if(now-tempStart>=1000){
  float t=temp.getTempCByIndex(0);ready=t>=-55&&t<=125;ticks=ready?round(t*16):0;
  temp.requestTemperatures();tempStart=now;
 }
 if(now-gate>=1000){
  noInterrupts();uint16_t n=pulses;pulses=0;interrupts();
  flow=round(n*1000.0/(now-gate));gate=now;
 }
 if(now-last<CADENCE)return;
 last=now;
 uint16_t l=analogRead(A0),f=analogRead(A1),p=analogRead(A2);
 digitalWrite(5,LOW);delayMicroseconds(2);digitalWrite(5,HIGH);delayMicroseconds(10);digitalWrite(5,LOW);
 uint16_t echo=pulseIn(6,HIGH,29000);
 float mean=0,m2=0;
 for(int i=1;i<=256;i++){float v=analogRead(A3),delta=v-mean;mean+=delta/i;m2+=delta*(v-mean);}
 uint16_t vib=round(sqrt(m2/256));
 float cm=echo*(331.3+.606*ticks/16.)/20000.;
 uint16_t mask=127;
 if(!ready)mask&=~1;
 if(flow>225||(flow&&flow<8))mask&=~2;
 if(!l||l==1023)mask&=~4;
 if(cm<2||cm>400)mask&=~8;
 if(!vib||vib>512)mask&=~16;
 if(f==1023)mask&=~32;
 if(p==1023)mask&=~64;
 uint16_t flags=seq|((flow||p>100)?256:0);
 sendFrame(0x101,(int16_t)round(ticks*6.25),round(flow*100./HZ_FLOW),flow,flags);
 sendFrame(0x102,l,echo,vib,flags);
 sendFrame(0x103,f,p,mask,0);
 sendFrame(0x104,now,now>>16,2,flags);seq++;
}
