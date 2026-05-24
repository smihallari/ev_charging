package group11.service;

import group11.domain.Role;
import group11.domain.User;
import group11.dto.AuthResponse;
import group11.dto.LoginRequest;
import group11.dto.RegisterRequest;
import group11.exception.BadRequestException;
import group11.repository.UserRepository;
import group11.security.JwtService;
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
