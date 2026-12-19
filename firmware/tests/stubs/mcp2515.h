// Simulated autowp MCP2515 driver: sent frames are recorded. Not part of the firmware.
#pragma once
#include "Arduino.h"
#include "can.h"
enum CAN_SPEED { CAN_125KBPS, CAN_250KBPS, CAN_500KBPS };
enum CAN_CLOCK { MCP_8MHZ, MCP_16MHZ, MCP_20MHZ };
class MCP2515 {
 public:
  enum ERROR { ERROR_OK = 0, ERROR_FAIL = 1, ERROR_ALLTXBUSY = 2, ERROR_FAILINIT = 3, ERROR_FAILTX = 4, ERROR_NOMSG = 5 };
  explicit MCP2515(uint8_t) {}
  ERROR reset() { return ERROR_OK; }
  ERROR setBitrate(CAN_SPEED, CAN_CLOCK) { return sim.canShieldPresent ? ERROR_OK : ERROR_FAIL; }
  ERROR setNormalMode() { loop_ = false; return ERROR_OK; }
  ERROR setLoopbackMode() { loop_ = true; return ERROR_OK; }
  ERROR sendMessage(const struct can_frame *f) {
    SimCanFrame s; s.t_ms = millis(); s.id = f->can_id; s.dlc = f->can_dlc; memcpy(s.d, f->data, 8);
    sim.canSent.push_back(s); if (loop_) lb_.push_back(*f); return ERROR_OK;
  }
  ERROR readMessage(struct can_frame *f) { if (lb_.empty()) return ERROR_NOMSG; *f = lb_.front(); lb_.pop_front(); return ERROR_OK; }
 private:
  bool loop_ = false; std::deque<can_frame> lb_;
};
