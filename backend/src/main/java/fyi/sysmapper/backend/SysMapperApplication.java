package fyi.sysmapper.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class SysMapperApplication {
    public static void main(String[] args) {
        SpringApplication.run(SysMapperApplication.class, args);
    }
}
