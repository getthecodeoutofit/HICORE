#pragma once
#include "Arduino.h"
#include <map>
class Preferences {
 public:
  bool begin(const char *, bool = false) { return true; }
  uint32_t getUInt(const char *k, uint32_t d) { return u_.count(k) ? u_[k] : d; }
  size_t putUInt(const char *k, uint32_t v) { u_[k] = v; return 4; }
  double getDouble(const char *k, double d) { return d_.count(k) ? d_[k] : d; }
  size_t putDouble(const char *k, double v) { d_[k] = v; return 8; }
  float getFloat(const char *k, float d) { return f_.count(k) ? f_[k] : d; }
  size_t putFloat(const char *k, float v) { f_[k] = v; return 4; }
  bool remove(const char *k) { f_.erase(k); d_.erase(k); u_.erase(k); return true; }
 private:
  std::map<std::string, uint32_t> u_; std::map<std::string, double> d_; std::map<std::string, float> f_;
};
