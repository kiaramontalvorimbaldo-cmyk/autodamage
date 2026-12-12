// Verifica web, PostgreSQL aislado y APK. Solo migra la base temporal de CI; no despliega ni usa claves reales.
def projectDirectory() {
    def value = params.PROJECT_DIR?.trim() ?: '.'
    if (!value.matches('[A-Za-z0-9_./-]+') || value.startsWith('/') || value.tokenize('/').contains('..')) {
        error('PROJECT_DIR debe ser una carpeta relativa del repositorio, sin .. ni rutas absolutas.')
    }
    return value
}

def inProject(Closure body) {
    dir(projectDirectory()) { body() }
}

def projectCommand(String command) {
    inProject {
        if (isUnix()) {
            sh(label: command, script: command)
        } else {
            bat(label: command, script: "@echo off\r\ncall ${command}")
        }
    }
}

def cleanGeneratedOutputs() {
    def dirsToClean = [
        '.next',
        '.next-ci',
        'coverage',
        'playwright-report',
        'junit-results',
        'test-results',
        'serenity-tests/target',
        'reports/postgres',
        'reports/android',
        'artifacts/android'
    ]
    dirsToClean.each { folder ->
        if (fileExists(folder)) {
            dir(folder) { deleteDir() }
        }
    }
}

pipeline {
    agent any
    options {
        skipDefaultCheckout(true)
        disableConcurrentBuilds()
        timeout(time: 45, unit: 'MINUTES')
        buildDiscarder(logRotator(numToKeepStr: '20', artifactNumToKeepStr: '10'))
    }
    triggers {
        cron('H 2 * * *')
    }
    parameters {
        string(name: 'PROJECT_DIR', defaultValue: '.', description: 'Carpeta que contiene package.json. Usa . si el proyecto es la raíz del repositorio.')
        string(name: 'POSTGRES_BIN', defaultValue: '', description: 'Carpeta de initdb y pg_ctl. Vacío: PostgreSQL 18 estándar en Windows o PATH en Linux. El agente debe poder crear una base temporal.')
        booleanParam(name: 'RUN_E2E', defaultValue: false, description: 'Ejecutar pruebas E2E públicas de Playwright. Los builds programados también las ejecutan.')
        string(name: 'ANDROID_SDK_PATH', defaultValue: '', description: 'Android SDK del agente, con Build Tools 36.0.0 y plataforma 36 o 37. Vacío: ANDROID_SDK_ROOT/ANDROID_HOME o ubicación del usuario.')
        string(name: 'SERENITY_JDK_TOOL', defaultValue: 'Java 25', description: 'Nombre del JDK configurado en Administrar Jenkins > Tools (Java 17 o superior).')
        string(name: 'SERENITY_MAVEN_TOOL', defaultValue: 'Maven 3.8.6', description: 'Nombre de Maven configurado en Administrar Jenkins > Tools.')
    }
    environment {
        CI = 'true'
        HUSKY = '0'
        NEXT_TELEMETRY_DISABLED = '1'
        PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = '1'
        // Usa el navegador ya instalado en el agente (msedge viene con Windows; cambia a 'chrome' si lo prefieres).
        PLAYWRIGHT_CHANNEL = 'msedge'
    }
    stages {
        stage('Checkout y preparación') {
            steps {
                script {
                    env.REPORTS_READY = 'false'
                    env.UNIT_STARTED = 'false'
                    env.APP_BUILD_OK = 'false'
                    env.E2E_STARTED = 'false'
                    env.BLACKBOX_STARTED = 'false'
                    env.SERENITY_STARTED = 'false'
                    env.POSTGRES_STARTED = 'false'
                    env.ANDROID_STARTED = 'false'
                }
                checkout scm
                script {
                    inProject {
                        if (!fileExists('package.json') || !fileExists('package-lock.json')) {
                            error('PROJECT_DIR no contiene el proyecto Node.js. Revisa la carpeta configurada.')
                        }
                        // Solo salidas generadas: evita publicar resultados de un build anterior.
                        cleanGeneratedOutputs()
                        env.REPORTS_READY = 'true'
                    }
                    projectCommand('node scripts/ci/preflight.mjs')
                    projectCommand('npm --version')
                }
            }
        }
        stage('Instalar dependencias') {
            steps { script { projectCommand('npm ci') } }
        }
        stage('Auditoría de dependencias') {
            steps {
                script {
                    catchError(buildResult: 'UNSTABLE', stageResult: 'UNSTABLE', catchInterruptions: false) {
                        projectCommand('npm audit --omit=dev --audit-level=high')
                    }
                }
            }
        }
        stage('Calidad del código') {
            steps {
                script {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        projectCommand('node scripts/ci/run.mjs lint')
                    }
                }
            }
        }
        stage('Verificar tipos') {
            steps {
                script {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        projectCommand('node scripts/ci/run.mjs typecheck')
                    }
                }
            }
        }
        stage('Pruebas unitarias, integración y cobertura') {
            steps {
                script {
                    env.UNIT_STARTED = 'true'
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        projectCommand('npm run test:ci')
                    }
                }
            }
        }
        stage('Compilar aplicación de prueba') {
            steps {
                script {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        projectCommand('npm run build:ci')
                        env.APP_BUILD_OK = 'true'
                    }
                }
            }
        }
        stage('Pruebas de Caja Negra (Playwright)') {
            when { expression { env.APP_BUILD_OK == 'true' } }
            steps {
                script {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        env.BLACKBOX_STARTED = 'true'
                        // Sin descarga: se usa el navegador instalado (PLAYWRIGHT_CHANNEL).
                        // projectCommand('node scripts/ci/run.mjs browsers')
                        projectCommand('node scripts/ci/run.mjs blackbox')
                    }
                }
            }
        }
        stage('Análisis SonarQube Cloud') {
            when { expression { env.UNIT_STARTED == 'true' } }
            steps {
                script {
                    catchError(buildResult: 'UNSTABLE', stageResult: 'UNSTABLE', catchInterruptions: false) {
                        def javaHome = tool(name: params.SERENITY_JDK_TOOL, type: 'hudson.model.JDK')
                        withEnv(["JAVA_HOME=${javaHome}", "PATH+JAVA=${javaHome}\\bin"]) {
                            withCredentials([string(credentialsId: 'SONAR_TOKEN', variable: 'SONAR_TOKEN')]) {
                                projectCommand('npx @sonar/scan -Dsonar.scanner.skipJreProvisioning=true')
                            }
                        }
                    }
                }
            }
        }
        stage('Pruebas E2E (Playwright)') {
            when {
                allOf {
                    expression { env.APP_BUILD_OK == 'true' }
                    anyOf {
                        expression { params.RUN_E2E }
                        triggeredBy 'TimerTrigger'
                    }
                }
            }
            steps {
                script {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        env.E2E_STARTED = 'true'
                        // Sin descarga: se usa el navegador instalado (PLAYWRIGHT_CHANNEL).
                        // projectCommand('npx playwright install chromium')
                        projectCommand('npm run test:e2e:ci')
                    }
                }
            }
        }
        stage('API con PostgreSQL real aislado') {
            when { expression { env.APP_BUILD_OK == 'true' } }
            steps {
                script {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        withEnv(["POSTGRES_BIN=${params.POSTGRES_BIN?.trim() ?: ''}"]) {
                            env.POSTGRES_STARTED = 'true'
                            projectCommand('npm run test:postgres:ci')
                        }
                    }
                }
            }
        }
        stage('Generar y verificar APK Android') {
            steps {
                script {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        def javaHome = tool(name: params.SERENITY_JDK_TOOL, type: 'hudson.model.JDK')
                        def androidSdk = params.ANDROID_SDK_PATH?.trim() ?: env.ANDROID_SDK_ROOT ?: env.ANDROID_HOME ?: ''
                        withEnv(["JAVA_HOME=${javaHome}", "ANDROID_SDK_ROOT=${androidSdk}"]) {
                            env.ANDROID_STARTED = 'true'
                            projectCommand('npm run android:ci')
                        }
                    }
                }
            }
        }
        stage('Pruebas Serenity de API') {
            when { expression { env.APP_BUILD_OK == 'true' } }
            steps {
                script {
                    catchError(buildResult: 'FAILURE', stageResult: 'FAILURE', catchInterruptions: false) {
                        def javaHome = tool(name: params.SERENITY_JDK_TOOL, type: 'hudson.model.JDK')
                        def mavenHome = tool(name: params.SERENITY_MAVEN_TOOL, type: 'hudson.tasks.Maven' + '\u0024' + 'MavenInstallation')