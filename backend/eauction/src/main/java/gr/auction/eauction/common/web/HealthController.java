package gr.auction.eauction.common.web;

import org.springframework.web.bind.annotation.*;

@RestController
public class HealthController {
  @GetMapping("/health") public Object health() { return java.util.Map.of("ok", true); }
}
