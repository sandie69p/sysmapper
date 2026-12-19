package fyi.sysmapper.backend.service;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.util.UUID;

@Service
public class SessionOwnerService {

    public static final String SESSION_COOKIE_NAME = "sysmapper_session";
    private static final String REQUEST_ATTR = SessionOwnerService.class.getName() + ".OWNER_ID";

    public String getOrCreateSessionOwnerId(HttpServletRequest request, HttpServletResponse response) {
        Object cached = request.getAttribute(REQUEST_ATTR);
        if (cached instanceof String s && !s.isBlank()) {
            return s;
        }

        String existing = readCookie(request);
        if (existing != null && !existing.isBlank()) {
            request.setAttribute(REQUEST_ATTR, existing);
            return existing;
        }

        String created = UUID.randomUUID().toString();
        boolean isSecure = request.isSecure()
                || "https".equalsIgnoreCase(request.getHeader("X-Forwarded-Proto"));

        ResponseCookie cookie = ResponseCookie.from(SESSION_COOKIE_NAME, created)
                .httpOnly(true)
                .secure(isSecure)
                .sameSite("Lax")
                .path("/")
                .maxAge(Duration.ofDays(365))
                .build();

        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
        request.setAttribute(REQUEST_ATTR, created);
        return created;
    }

    public String getPersonalDefaultMapId(String sessionOwnerId) {
        return "personal:" + sessionOwnerId;
    }

    private static String readCookie(HttpServletRequest request) {
        Cookie[] cookies = request.getCookies();
        if (cookies == null) return null;
        for (Cookie c : cookies) {
            if (SESSION_COOKIE_NAME.equals(c.getName()) && c.getValue() != null && !c.getValue().isBlank()) {
                return c.getValue().trim();
            }
        }
        return null;
    }
}
