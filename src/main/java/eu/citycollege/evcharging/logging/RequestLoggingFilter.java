package eu.citycollege.evcharging.logging;

import eu.citycollege.evcharging.config.InstanceInfo;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Instant;

/**
 * Logs one structured line per HTTP request. Required for the PaaS deployment task,
 * the line includes: timestamp, HTTP method, requested URI, response status code,
 * processing time (ms) and the instance identifier. Runs first ({@code HIGHEST_PRECEDENCE})
 * so the measured time wraps the whole chain.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestLoggingFilter extends OncePerRequestFilter {

    private static final Logger log = LoggerFactory.getLogger("access");

    private final InstanceInfo instanceInfo;

    public RequestLoggingFilter(InstanceInfo instanceInfo) {
        this.instanceInfo = instanceInfo;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain)
            throws ServletException, IOException {

        long startNanos = System.nanoTime();
        String instanceId = instanceInfo.getInstanceId();
        MDC.put("instanceId", instanceId);

        try {
            filterChain.doFilter(request, response);
        } finally {
            long elapsedMs = (System.nanoTime() - startNanos) / 1_000_000;
            String uri = request.getRequestURI()
                    + (request.getQueryString() != null ? "?" + request.getQueryString() : "");

            log.info("ts={} method={} uri={} status={} durationMs={} instance={}",
                    Instant.now(),
                    request.getMethod(),
                    uri,
                    response.getStatus(),
                    elapsedMs,
                    instanceId);

            MDC.remove("instanceId");
        }
    }
}
