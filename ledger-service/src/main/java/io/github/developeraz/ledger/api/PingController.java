package io.github.developeraz.ledger.api;

import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Liveness only. Does not touch the database, so a cold pool cannot delay the answer. */
@RestController
public class PingController {
    @GetMapping("/v1/ping")
    public Map<String, Object> ping() {
        return Map.of("ok", true);
    }
}
