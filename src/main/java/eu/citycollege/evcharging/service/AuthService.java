package eu.citycollege.evcharging.service;

import eu.citycollege.evcharging.domain.Role;
import eu.citycollege.evcharging.domain.User;
import eu.citycollege.evcharging.dto.AuthResponse;
import eu.citycollege.evcharging.dto.LoginRequest;
import eu.citycollege.evcharging.dto.RegisterRequest;
import eu.citycollege.evcharging.exception.BadRequestException;
import eu.citycollege.evcharging.repository.UserRepository;
import eu.citycollege.evcharging.security.JwtService;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtService jwtService;

    public AuthService(UserRepository userRepository,
                       PasswordEncoder passwordEncoder,
                       AuthenticationManager authenticationManager,
                       JwtService jwtService) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.authenticationManager = authenticationManager;
        this.jwtService = jwtService;
    }

    /** Self-registration always creates a DRIVER. ADMIN accounts are provisioned by seeding. */
    @Transactional
    public AuthResponse register(RegisterRequest request) {
        if (userRepository.existsByUsername(request.username())) {
            throw new BadRequestException("Username already taken");
        }
        User user = new User(
                request.username(),
                passwordEncoder.encode(request.password()),
                request.fullName(),
                Role.DRIVER);
        userRepository.save(user);
        return issueToken(user.getUsername(), user.getRole().name());
    }

    /** Authenticates via Spring Security (BCrypt verify) and issues a JWT. */
    public AuthResponse login(LoginRequest request) {
        // Throws BadCredentialsException on failure -> handled as 401.
        authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.username(), request.password()));

        User user = userRepository.findByUsername(request.username())
                .orElseThrow(() -> new BadRequestException("Invalid username or password"));
        return issueToken(user.getUsername(), user.getRole().name());
    }

    private AuthResponse issueToken(String username, String role) {
        Instant issuedAt = Instant.now();
        String token = jwtService.generateToken(username, role);
        return new AuthResponse(token, "Bearer", username, role, jwtService.expiryFor(issuedAt));
    }
}
