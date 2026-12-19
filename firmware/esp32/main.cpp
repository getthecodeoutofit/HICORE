#include <Arduino.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <LittleFS.h>
#include <MQTT.h>
#include <ArduinoJson.h>
#include <driver/twai.h>
#include <esp_task_wdt.h>
#include <esp_idf_version.h>
#include <sys/time.h>
#include "../spec.h"
const char *asset="hicore-node-1";
String topic=String("hicore/")+asset+"/",host,ssid,pass,ca,cert,priv;
WiFiClientSecure tls;
MQTTClient mqtt(2048);
volatile bool online,joining,storageFault;
volatile int cloudRisk;
volatile uint32_t alertAt;
struct Packet{int r[7];uint8_t seq,mask;bool fault,on;int64_t ms;uint32_t boot;};
QueueHandle_t queue;
uint32_t lastGood;
int localRisk;
bool bad=true;
String readFile(String name){File f=LittleFS.open(name,"r");return f?f.readString():String();}
int convert(Packet &p,JsonDocument &d){
 int *r=p.r;
 float t=r[0]/16.f,l=INVERT?1023-r[2]:r[2],dist=r[3]*(331.3f+.606f*t)/20000;
 float x[]={t,float(r[1]/HZ_FLOW),constrain((CLEAR_RAW-l)*100.f/(CLEAR_RAW-OPAQUE_RAW),0.f,100.f),r[3]?max(0.f,HEIGHT_CM-dist):0.f,float(r[4]*VIB_SCALE),r[5]*FILTER_FS/1023.f,r[6]*PUMP_FS/1023.f};
 int risk=0;
 if(dist<2||dist>400)p.mask&=~8;
 for(int i=0;i<7;i++){
  d[raw[i]]=r[i];d[fields[i]]=x[i]*scaleBy[i];
  if(!(p.mask&(1<<i))||(!p.on&&(i==1||i>=5)))continue;
  if((x[i]-failAt[i])*directionBy[i]>=0)risk=2;
  else if((x[i]-warnAt[i])*directionBy[i]>=0)risk=max(risk,1);
 }
 d["sensor_ok"]=p.mask;d["fault_flag"]=risk||p.mask!=127||p.fault;d["can_fault"]=p.fault;d["pump_on"]=p.on;
 d["status"]=risk==2?"critical":risk?"warning":"healthy";
 d["dp_ratio"]=r[6]?x[5]*scaleBy[5]/(x[6]*scaleBy[6]):0;
 return risk;
}
int64_t utc(){
 timeval tv;gettimeofday(&tv,nullptr);
 return tv.tv_sec>1700000000?int64_t(tv.tv_sec)*1000+tv.tv_usec/1000:0;
}
String payload(Packet p){
 JsonDocument d;convert(p,d);
 d["asset_id"]=asset;d["machine_id"]=asset;d["device_id"]=asset;d["seq"]=p.seq;d["fw_version"]="2.0";d["source"]="real";d["scaling_profile"]=PROFILE;
 if(!p.ms)p.ms=utc()-uint32_t(millis()-p.boot);
 time_t s=p.ms/1000;tm tmv;gmtime_r(&s,&tmv);
 char buf[40];strftime(buf,25,"%Y-%m-%dT%H:%M:%S",&tmv);snprintf(buf+19,12,".%03dZ",int(p.ms%1000));
 d["timestamp"]=buf;d["ts_epoch_ms"]=p.ms;String out;serializeJson(d,out);return out;
}
void alert(String &name,String &body){
 JsonDocument d;if(deserializeJson(d,body))return;
 String s=d["status"]|"healthy";cloudRisk=s=="critical"?2:s=="warning"?1:0;alertAt=millis();
}
void keys(WiFiClientSecure &c){c.setCACert(ca.c_str());c.setCertificate(cert.c_str());c.setPrivateKey(priv.c_str());c.setHandshakeTimeout(5);}
bool publish(String body){
 if(mqtt.connected()&&mqtt.publish(topic+"telemetry",body,false,1))return true;
 WiFiClientSecure httpTls;keys(httpTls);HTTPClient h;
 if(!h.begin(httpTls,"https://"+host+":8443/topics/"+topic+"telemetry?qos=1"))return false;
 h.setTimeout(4000);h.addHeader("Content-Type","application/json");int rc=h.POST(body);h.end();return rc>=200&&rc<300;
}
void network(void*){
 esp_task_wdt_add(NULL);
 WiFi.mode(WIFI_STA);WiFi.setAutoReconnect(true);WiFi.begin(ssid.c_str(),pass.c_str());configTime(0,0,"pool.ntp.org","time.google.com");
 keys(tls);mqtt.begin(host.c_str(),8883,tls);mqtt.onMessage(alert);mqtt.setOptions(30,true,4000);
 uint32_t next=0,backoff=1000,retry=0,wifiAt=0,wifiDelay=1000;
 uint32_t head=readFile("/head").toInt(),tail=head;
 auto slot=[](uint32_t n){return String("/p")+String(n%512);};
 while(tail-head<512&&LittleFS.exists(slot(tail)))tail++;
 for(;;){
  esp_task_wdt_reset();
  bool wifi=WiFi.status()==WL_CONNECTED;
  if(!wifi&&int32_t(millis()-wifiAt)>=0){WiFi.reconnect();wifiAt=millis()+wifiDelay;wifiDelay=min(60000U,wifiDelay*2);}
  if(wifi)wifiDelay=1000;
  bool ready=wifi&&utc()&&host.length()&&ca.length()&&priv.length()&&cert.length();
  joining=wifi&&!online;
  if(ready&&!mqtt.connected()&&int32_t(millis()-next)>=0){
   if(mqtt.connect(asset)){mqtt.subscribe(topic+"alerts",1);mqtt.publish(topic+"status","{\"online\":true}",false,1);backoff=1000;}
   else backoff=min(60000U,backoff*2);
   next=millis()+backoff;
  }
  if(ready)mqtt.loop();
  online=ready&&mqtt.connected();
  Packet p;
  if(xQueueReceive(queue,&p,0)){
   bool sent=ready&&tail==head&&int32_t(millis()-retry)>=0&&publish(payload(p));
   if(!sent){
    if(tail==head)retry=millis()+2000;
    if(tail-head<512){
     File f=LittleFS.open(slot(tail),"w");
     if(f&&f.write((uint8_t*)&p,sizeof p)==sizeof p)tail++;else storageFault=true;
     f.close();
    }else storageFault=true;
   }
  }
  if(ready&&tail!=head&&int32_t(millis()-retry)>=0){
   File f=LittleFS.open(slot(head),"r");bool ok=f&&f.read((uint8_t*)&p,sizeof p)==sizeof p;f.close();
   if(!ok||publish(payload(p))){
    LittleFS.remove(slot(head++));File cursor=LittleFS.open("/head","w");cursor.print(head);cursor.close();storageFault=!ok;
   }else retry=millis()+5000;
  }
  delay(20);
 }
}
void setup(){
 Serial.begin(115200);
 for(int i=25;i<=27;i++)pinMode(i,OUTPUT);
 if(!LittleFS.begin(false))storageFault=true;
 JsonDocument cfg;deserializeJson(cfg,readFile("/settings.json"));host=cfg["endpoint"].as<String>();ssid=cfg["ssid"].as<String>();pass=cfg["password"].as<String>();
 ca=readFile("/root.pem");cert=readFile("/cert.pem");priv=readFile("/private.key");
 twai_general_config_t g=TWAI_GENERAL_CONFIG_DEFAULT(GPIO_NUM_13,GPIO_NUM_35,TWAI_MODE_NORMAL);
 twai_timing_config_t t=TWAI_TIMING_CONFIG_500KBITS();twai_filter_config_t f=TWAI_FILTER_CONFIG_ACCEPT_ALL();
 twai_driver_install(&g,&t,&f);twai_start();
 #if ESP_IDF_VERSION_MAJOR < 5
 esp_task_wdt_init(45,true);
 #else
 esp_task_wdt_config_t wd={45000,0,true};if(esp_task_wdt_reconfigure(&wd)!=ESP_OK)esp_task_wdt_init(&wd);
 #endif
 esp_task_wdt_add(NULL);
 queue=xQueueCreate(128,sizeof(Packet));xTaskCreatePinnedToCore(network,"iot",16384,NULL,1,NULL,0);
}
void loop(){
 esp_task_wdt_reset();
 static Packet p={};static int expected=0x101,previous=-1;
 twai_message_t m;
 if(twai_receive(&m,pdMS_TO_TICKS(10))==ESP_OK){
  uint16_t w[4];memcpy(w,m.data,8);
  int id=m.identifier;
  if(id!=expected){bad=true;expected=0x101;}
  if(m.extd||m.rtr||m.data_length_code!=8||id!=expected||(id!=0x101&&id!=0x103&&uint8_t(w[3])!=p.seq)){bad=true;expected=0x101;}
  else{
   expected++;
   if(id==0x101){
    p.seq=w[3];p.on=w[3]&256;p.r[0]=round(int16_t(w[0])*.16);p.r[1]=w[2];
    if((previous>=0&&uint8_t(previous+1)!=p.seq)||abs(int(w[1])-int(round(w[2]*100./HZ_FLOW)))>1)bad=true;
   }
   if(id==0x102){p.r[2]=w[0];p.r[3]=w[1];p.r[4]=w[2];}
   if(id==0x103){p.r[5]=w[0];p.r[6]=w[1];p.mask=w[2];if(w[3]||w[2]>127)bad=true;}
   if(id==0x104){
    expected=0x101;previous=p.seq;p.boot=lastGood=millis();p.ms=utc();p.fault=bad||storageFault||w[2]!=2;
    JsonDocument d;localRisk=convert(p,d);if(p.mask!=127||p.fault)localRisk=max(localRisk,1);
    bad=xQueueSend(queue,&p,0)!=pdTRUE;
   }
  }
 }
 int risk=max(localRisk,millis()-alertAt<120000?int(cloudRisk):0);
 digitalWrite(25,online||(joining&&millis()/400%2));digitalWrite(26,risk<2&&(risk||bad||storageFault||millis()-lastGood>=3000));digitalWrite(27,risk>=2);
}
