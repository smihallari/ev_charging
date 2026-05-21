package eu.citycollege.evcharging.config;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.UUID;

/**
 * Resolves a stable identifier for the running instance. On Heroku, the platform
 * sets the {@code DYNO} env var (e.g. "web.1", "web.2"); locally we fall back to
 * the hostname, then to a random suffix. Used in request logs so that, when the
 * app is scaled to multiple dynos, each log line shows which instance served it.
 */
@Component
public class InstanceInfo {

    @Value("${DYNO:}")
    private String dyno;

    private String instanceId;

    @PostConstruct
    void init() {
        if (dyno != null && !dyno.isBlank()) {
            instanceId = dyno;
            return;
        }
        try {
            instanceId = InetAddress.getLocalHost().getHostName();
        } catch (UnknownHostException e) {
            instanceId = "instance-" + UUID.randomUUID().toString().substring(0, 8);
        }
    }

    public String getInstanceId() {
        return instanceId;
    }
}
